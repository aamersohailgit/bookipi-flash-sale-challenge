/**
 * Flash-sale stress test (k6) — Royal Enfield Shotgun 650 Limited Edition demo.
 *
 * Run prepare-riders.js first: every rider verifies email + phone with the demo OTP before the
 * sale (like real riders before 12:00). This script then only measures the 12:00 rush.
 * "storm":       every storm rider (USERS from the verify phase) presses Buy at RATE req/s.
 * "duplicates":  50 riders each press Buy 10× at the same instant (same email + phone).
 * "phoneReuse":  50 riders try again with a NEW email but the SAME phone as a duplicate rider.
 *
 * Pass criteria (thresholds):
 *   - exactly STOCK purchases are SECURED (no oversell, no undersell)
 *   - zero unexpected responses (5xx, 401, timeouts); 403/409/410 are valid business outcomes
 *   - every response carries a known result code
 *   - storm p95 latency under 1 s (typically 130–540 ms on a laptop)
 * One-per-email and one-per-phone are then proven by `npm run stress:verify`.
 */
import { check } from 'k6';
import { SharedArray } from 'k6/data';
import exec from 'k6/execution';
import http from 'k6/http';
import { Counter } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';
const STOCK = Number(__ENV.STOCK || 100);
const RATE = Number(__ENV.RATE || 1000);
const DUP_RIDERS = 50;

const RESULTS = ['SECURED', 'ALREADY_PURCHASED', 'SOLD_OUT', 'NOT_STARTED', 'ENDED'];
const counters = Object.fromEntries(RESULTS.map((r) => [r, new Counter(`result_${r}`)]));

// Rider passes from the verify phase (prepare-riders.js). SharedArray callbacks run once and
// the data is shared read-only by every VU. Parsing at top level would repeat it per VU.
const load = (key) => new SharedArray(key, () => JSON.parse(open('/out/riders.json'))[key]);
const stormPasses = load('storm');
const dupPasses = load('dups');
const reusePasses = load('reuse');

http.setResponseCallback(http.expectedStatuses(200, 201, 403, 409, 410));

export const options = {
  scenarios: {
    storm: {
      executor: 'constant-arrival-rate',
      exec: 'storm',
      rate: RATE,
      timeUnit: '1s',
      duration: `${Math.ceil(stormPasses.length / RATE)}s`,
      preAllocatedVUs: 500,
      maxVUs: 2000,
    },
    duplicates: {
      executor: 'per-vu-iterations',
      exec: 'duplicates',
      vus: DUP_RIDERS * 10,
      iterations: 1,
    },
    phoneReuse: {
      executor: 'per-vu-iterations',
      exec: 'phoneReuse',
      vus: DUP_RIDERS,
      iterations: 1,
    },
  },
  thresholds: {
    result_SECURED: [`count==${STOCK}`],
    'http_req_failed{phase:buy}': ['rate==0'],
    checks: ['rate==1'],
    'http_req_duration{scenario:storm}': ['p(95)<1000'], // laptop: k6 + 7 containers share one VM
  },
  summaryTrendStats: ['avg', 'p(50)', 'p(95)', 'p(99)', 'max'],
};

function buy(pass) {
  const res = http.post(`${BASE_URL}/api/purchases`, null, {
    headers: { Authorization: `Bearer ${pass}` },
    tags: { name: 'POST /api/purchases', phase: 'buy' },
  });
  const result = res.json('result');
  check(res, { 'known result code': () => RESULTS.includes(result) });
  if (counters[result]) counters[result].add(1);
}

export function storm() {
  buy(stormPasses[exec.scenario.iterationInTest % stormPasses.length]);
}

export function duplicates() {
  buy(dupPasses[exec.vu.idInTest % DUP_RIDERS]);
}

export function phoneReuse() {
  buy(reusePasses[exec.vu.idInTest % DUP_RIDERS]);
}
