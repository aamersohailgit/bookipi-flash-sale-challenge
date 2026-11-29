/**
 * Verify phase (before 12:00): every rider proves their email + phone with the demo OTP and
 * receives a signed rider pass. Writes the passes to /out/riders.json for purchase-storm.js.
 *
 * Riders:
 *   storm-<i>@demo.in      unique email + unique phone (USERS of them)
 *   dup-<i>@demo.in        50 riders who will press Buy 10 times each
 *   dup-<i>-alt@demo.in    the same 50 phones with a second email (must never get a 2nd bike)
 */
import { fail } from 'k6';
import http from 'k6/http';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';
const USERS = Number(__ENV.USERS || 5000);
const DUP_RIDERS = 50;
const JSON_HEADERS = { 'Content-Type': 'application/json' };

export const options = { setupTimeout: '300s', vus: 1, iterations: 1 };

const phone = (n) => `+91 9${String(n).padStart(9, '0')}`;

function verifyAll(riders) {
  const passes = [];
  const post = (path, body) => [
    'POST',
    `${BASE_URL}${path}`,
    JSON.stringify(body),
    { headers: JSON_HEADERS },
  ];
  for (let i = 0; i < riders.length; i += 200) {
    const chunk = riders.slice(i, i + 200);
    const sent = http.batch(chunk.map((r) => post('/api/otp/request', r)));
    const verified = http.batch(
      chunk.map((r, j) => post('/api/otp/verify', { ...r, code: sent[j].json('demoCode') })),
    );
    for (const res of verified) {
      if (res.status !== 200) fail(`verification failed: ${res.status} ${res.body}`);
      passes.push(res.json('pass'));
    }
  }
  return passes;
}

export function setup() {
  const storm = Array.from({ length: USERS }, (_, i) => ({
    email: `storm-${i}@demo.in`,
    phone: phone(i),
  }));
  const dups = Array.from({ length: DUP_RIDERS }, (_, i) => ({
    email: `dup-${i}@demo.in`,
    phone: phone(800000 + i),
  }));
  const reuse = dups.map((r, i) => ({ email: `dup-${i}-alt@demo.in`, phone: r.phone }));
  return { storm: verifyAll(storm), dups: verifyAll(dups), reuse: verifyAll(reuse) };
}

export default function () {}

export function handleSummary(data) {
  const riders = data.setup_data;
  return {
    '/out/riders.json': JSON.stringify(riders),
    stdout: `Verified ${riders.storm.length + riders.dups.length + riders.reuse.length} riders\n`,
  };
}
