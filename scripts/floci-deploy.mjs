import fs from 'node:fs';
import path from 'node:path';
import { createPublicKey, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import dotenv from 'dotenv';

const base = process.env.CAMPUSMART_FLOCI_URL || 'http://127.0.0.1:4588';
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) throw new Error('Use a loopback Floci URL.');
const project = process.env.CAMPUSMART_FLOCI_PROJECT || 'floci-local';
if (!/^[a-z][a-z0-9-]+$/.test(project)) throw new Error('Invalid Floci project ID.');
const location = 'asia-south1';
const services = '/v2/projects/' + project + '/locations/' + location + '/services';
const servicePath = services + '/campusmart';
const instances = '/v1/projects/' + project + '/instances';
const instancePath = instances + '/campusmart-db';
const bucket = project === 'floci-local' ? 'campusmart-uploads' : project + '-campusmart-uploads';
const image = process.env.CAMPUSMART_FLOCI_IMAGE || 'campusmart:floci-upgrade';
const backupDir = 'work/floci-recovery';
const localEnv = fs.existsSync('.env') ? dotenv.parse(fs.readFileSync('.env')) : {};
const headers = { 'content-type': 'application/json' };
const randomSecret = () => randomBytes(32).toString('hex');

async function request(route, options = {}, accepted = []) {
  const response = await fetch(base + route, { ...options, signal: AbortSignal.timeout(90000) });
  if (!response.ok && !accepted.includes(response.status)) {
    throw new Error((options.method || 'GET') + ' ' + route + ' returned HTTP ' + response.status);
  }
  return response;
}

function docker(args, options = {}) {
  const result = spawnSync('docker', args, { stdio: ['ignore', 'inherit', 'inherit'], ...options });
  if (result.status !== 0) throw new Error('Docker ' + args[0] + ' failed.');
  return result.stdout;
}

const existing = await request(servicePath, {}, [404]);
const service = existing.ok ? await existing.json() : null;
const old = Object.fromEntries((service?.template.containers[0].env ?? []).map(({ name, value }) => [name, value]));
let instance = await request(instancePath, {}, [404]);
if (instance.status === 404) {
  if (service) throw new Error('The existing service has no Cloud SQL instance. Restore the instance before deploying.');
  await request(instances, { method:'POST', headers, body:JSON.stringify({
    name:'campusmart-db', region:location, databaseVersion:'MYSQL_8_0', settings:{ tier:'db-f1-micro' }
  }) });
  instance = await request(instancePath);
}
const dbHost = (await instance.json()).flociDataPlane?.host;
if (!dbHost || (service && (old.DB_NAME !== 'campusmart' || !old.DB_USER || !old.DB_PASSWORD))) {
  throw new Error('The CampusMart Cloud SQL settings are incomplete.');
}

fs.mkdirSync(backupDir, { recursive:true });
let dbPassword = old.DB_PASSWORD;
if (!service) {
  // Keep just the generated bootstrap password locally so an interrupted first deploy can be retried.
  const bootstrapFile = path.join(backupDir, 'bootstrap-' + project + '-' + new URL(base).port + '.env');
  if (!fs.existsSync(bootstrapFile)) fs.writeFileSync(bootstrapFile, randomSecret(), { flag:'wx' });
  dbPassword = fs.readFileSync(bootstrapFile, 'utf8').trim();
  if (!/^[0-9a-f]{64}$/.test(dbPassword)) throw new Error('Invalid local bootstrap password.');
  const users = instancePath + '/users';
  const [account] = ((await (await request(users)).json()).items ?? []).filter(user => user.name === 'campusmart_user');
  if (!account) {
    await request(users, { method:'POST', headers, body:JSON.stringify({
      name:'campusmart_user', host:'%', password:dbPassword
    }) });
  }
}
const dbContainer = 'floci-gcp-cloudsql-' + project + '-campusmart-db';
if (!service) {
  const initSql = "CREATE DATABASE IF NOT EXISTS campusmart CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\n" +
    "GRANT ALL PRIVILEGES ON campusmart.* TO 'campusmart_user'@'%';\n";
  docker(['exec','-i',dbContainer,'sh','-c','MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql --protocol=socket -uroot'],
    { input:initSql, stdio:['pipe','inherit','inherit'] });
}
const publicKey = docker(['exec',dbContainer,'cat','/var/lib/mysql/public_key.pem'],
  { encoding:'utf8', stdio:['ignore','pipe','inherit'] });
if (createPublicKey(publicKey).asymmetricKeyType !== 'rsa') throw new Error('Unexpected MySQL server public key type.');
const dbEnv = {
  DB_SERVER_PUBLIC_KEY:Buffer.from(publicKey).toString('base64'),
  DB_HOST:dbHost, DB_PORT:'3306', DB_USER:old.DB_USER || 'campusmart_user', DB_PASSWORD:dbPassword, DB_NAME:'campusmart'
};
const jwtSecret = old.JWT_SECRET?.length >= 32 ? old.JWT_SECRET : randomSecret();
const envFile = path.join(backupDir, 'migration-' + randomBytes(6).toString('hex') + '.env');
fs.writeFileSync(envFile, Object.entries({ ...dbEnv, MYSQL_PWD:dbPassword, JWT_SECRET:jwtSecret })
  .map(([key, value]) => key + '=' + value).join('\n') + '\n', { flag:'wx' });
try {
  if (service) {
    const dump = fs.openSync(path.join(backupDir, 'cloudsql-' + Date.now() + '.sql'), 'wx');
    try {
      docker(['run','--rm','--network','bridge','--env-file',envFile,'mysql:8.0.46','mysqldump',
        '--single-transaction','--no-tablespaces','--host',dbHost,'--user',dbEnv.DB_USER,dbEnv.DB_NAME],
        { stdio:['ignore',dump,'inherit'] });
    } finally { fs.closeSync(dump); }
    console.log('Saved a Cloud SQL backup.');
  }
  docker(['run','--rm','--network','bridge','--env-file',envFile,image,'node','server/db/setup.js',...(service ? ['--no-seed'] : [])]);
} finally { fs.unlinkSync(envFile); }

await request('/storage/v1/b?project=' + project, {
  method:'POST', headers, body:JSON.stringify({ name:bucket, location:'ASIA' })
}, [409]);

let uploadSource = 'server/uploads';
if ((service?.template.volumes ?? []).some(volume => volume.gcs?.bucket === bucket)) {
  const revision = service.latestReadyRevision?.split('/').at(-1);
  if (!/^campusmart-\d+$/.test(revision ?? '')) throw new Error('No ready revision to back up.');
  const ids = docker(['ps','--filter','name=floci-gcp-cloudrun-campusmart-' + revision + '-','--format','{{.ID}}'],
    { encoding:'utf8', stdio:['ignore','pipe','inherit'] });
  const container = ids.trim().split(/\r?\n/)[0];
  uploadSource = path.join(backupDir, 'uploads-before-rollout-' + Date.now());
  fs.mkdirSync(uploadSource);
  if (/^[a-f0-9]{12}$/.test(container ?? '')) {
    docker(['cp',container + ':/app/server/uploads/.',uploadSource]);
  } else {
    const volumes = docker(['volume','ls','--filter','name=floci-gcp-cloudrun-gcs-' + revision + '-uploads-','--format','{{.Name}}'],
      { encoding:'utf8', stdio:['ignore','pipe','inherit'] }).trim().split(/\r?\n/).filter(Boolean);
    if (volumes.length !== 1) throw new Error('Cannot identify the persistent uploads for the inactive revision.');
    const reader = docker(['run','--rm','-d','--network','none','--mount','type=volume,src=' + volumes[0] + ',dst=/uploads,readonly','alpine:3.20','sleep','90'],
      { encoding:'utf8', stdio:['ignore','pipe','inherit'] }).trim();
    try { docker(['cp',reader + ':/uploads/.',uploadSource]); }
    finally { docker(['stop',reader]); }
  }
}
// Seed the new volume before the previous revision syncs its writable snapshot.
const recoverySources = service ? [uploadSource, path.join(backupDir, 'uploads')] : [];
for (const folder of recoverySources) {
  if (!fs.existsSync(folder)) continue;
  for (const name of fs.readdirSync(folder)) {
    if (!/^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(name)) continue;
    await request('/upload/storage/v1/b/' + bucket + '/o?uploadType=media&ifGenerationMatch=0&name=' + name, {
      method:'POST', headers:{ 'content-type':'application/octet-stream' }, body:fs.readFileSync(path.join(folder, name))
    }, [409,412]);
  }
}
const values = {
  ...dbEnv, NODE_ENV:'production', COOKIE_SECURE:'false', PORT:'8080', UPLOAD_DIR:'/app/server/uploads',
  ...(service?.urls?.[0] ? { CLIENT_ORIGIN:service.urls[0] } : {}),
  JWT_SECRET:jwtSecret, EMAIL_API_KEY:localEnv.EMAIL_API_KEY || old.EMAIL_API_KEY || '',
  EMAIL_SENDER:localEnv.EMAIL_SENDER || old.EMAIL_SENDER || ''
};
if (!values.EMAIL_API_KEY || !values.EMAIL_SENDER) console.log('Brevo is unconfigured. Set EMAIL_API_KEY and EMAIL_SENDER in .env before sending email.');

const name = 'projects/' + project + '/locations/' + location + '/services/campusmart';
const target = service ? servicePath + '?updateMask=template' : services + '?serviceId=campusmart';
const update = await (await request(target, {
  method:service ? 'PATCH' : 'POST', headers, body:JSON.stringify({
    name,
    template:{
      volumes:[{ name:'uploads', gcs:{ bucket, readOnly:false } }],
      containers:[{
        image, ports:[{ containerPort:8080 }],
        env:Object.entries(values).map(([name,value]) => ({name,value})),
        volumeMounts:[{name:'uploads', mountPath:'/app/server/uploads'}]
      }]
    }
  })
})).json();
if (!update.name) throw new Error('Floci did not return a deployment operation.');
for (let attempt=0; attempt<75; attempt++) {
  const status = await (await request('/v2/' + update.name)).json();
  if (status.done) {
    if (status.error) throw new Error('Floci deployment failed with operation code ' + status.error.code);
    const ready = await (await request(servicePath)).json();
    console.log('CampusMart is ready at ' + ready.urls[0]);
    process.exit(0);
  }
  await new Promise(resolve => setTimeout(resolve,1500));
}
throw new Error('Timed out waiting for Floci deployment.');
