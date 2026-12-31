import { College } from '../types';
import list from '../../shared/colleges.json';

// One list shared with the server (shared/colleges.json), so both sides validate against the same data.
// This full list is still used everywhere to look a college up by id (so older accounts keep working).
export const colleges: College[] = list;

// Only these colleges appear in the login / sign-up picker, in this order.
// `domain` is the email ending shown under the email box. Edit a domain here if a college uses a different one.
export interface LoginCollege extends College {
  domain: string;
}
const PICKER: { id: string; domain: string }[] = [
  { id: 'bmsce', domain: 'bmsce.ac.in' },
  { id: 'rvce', domain: 'rvce.edu.in' },
  { id: 'msrit', domain: 'msrit.edu' },
  { id: 'pes', domain: 'pes.edu' },
  { id: 'uvce', domain: 'uvce.ac.in' },
  { id: 'nitk', domain: 'nitk.edu.in' }
];

export const loginColleges: LoginCollege[] = PICKER.flatMap((p) => {
  const c = list.find((x) => x.id === p.id);
  return c ? [{ ...c, domain: p.domain }] : [];
});
