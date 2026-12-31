import { execFile } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import { promisify } from 'node:util';

const docker = promisify(execFile);
const host = '127.0.0.1';
const port = 4590;
const serviceUrl = 'http://127.0.0.1:4588/v2/projects/floci-local/locations/asia-south1/services/campusmart';
let publishedPort;
let refreshPending;

async function findTarget() {
  const response = await fetch(serviceUrl, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('Floci returned HTTP ' + response.status);
  const service = await response.json();
  const revision = service.latestReadyRevision?.split('/').at(-1);
  if (!/^campusmart-\d+$/.test(revision ?? '')) throw new Error('CampusMart has no ready revision');
  const { stdout: ids } = await docker('docker', [
    'ps', '--filter', 'name=floci-gcp-cloudrun-campusmart-' + revision + '-', '--format', '{{.ID}}'
  ], { timeout: 8000 });
  const [containerId] = ids.trim().split(/\r?\n/);
  if (!/^[a-f0-9]{12}$/.test(containerId)) throw new Error('The ready revision has no running container');
  const { stdout } = await docker('docker', ['port', containerId, '8080/tcp'], { timeout: 8000 });
  const address = stdout.split(/\r?\n/).find(line => /^127\.0\.0\.1:\d+$/.test(line));
  if (!address) throw new Error('The ready revision has no loopback port');
  publishedPort = Number(address.split(':')[1]);
}

function refreshTarget() {
  // A transient discovery error should not drop traffic to an already working revision.
  refreshPending ??= findTarget().catch(() => {}).finally(() => { refreshPending = undefined; });
  return refreshPending;
}

const message = 'CampusMart is starting. Retry.\n';
const unavailable = 'HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Type: text/plain\r\nContent-Length: ' + Buffer.byteLength(message) + '\r\n\r\n' + message;

async function forward(client) {
  client.on('error', () => client.destroy());
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt || !publishedPort) await refreshTarget();
    if (client.destroyed) return;
    if (!publishedPort) break;
    const upstream = net.connect({ host, port: publishedPort });
    try {
      await once(upstream, 'connect', { signal: AbortSignal.timeout(2500) });
    } catch {
      upstream.destroy();
      continue;
    }
    if (client.destroyed) {
      upstream.destroy();
      return;
    }
    client.once('close', () => upstream.destroy());
    upstream.once('error', () => client.destroy());
    client.pipe(upstream);
    upstream.pipe(client);
    return;
  }
  client.end(unavailable);
}

await refreshTarget();
const server = net.createServer(client => { void forward(client); });
server.once('error', error => {
  console.error('CampusMart gateway:', error.message);
  process.exitCode = 1;
});
server.listen(port, host, () => {
  console.log('CampusMart gateway: http://' + host + ':' + port);
  const refresh = setInterval(refreshTarget, 2000);
  server.once('close', () => clearInterval(refresh));
});
