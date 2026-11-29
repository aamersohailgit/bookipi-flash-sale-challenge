# Flash Sale System: Royal Enfield Shotgun 650 Limited Edition

A high-throughput flash sale for **one product with limited stock**, explained through a real-world bike drop.

> **The story.** 100 numbered Royal Enfield Shotgun 650 Limited Edition bikes go on sale at **12:00 sharp**. Thousands of riders press **Buy now** in the same second.
> The system must sell **exactly 100**, allow **one per rider** (checked by email _and_ mobile number), accept nothing before 12:00 or after close, and **stay up**.

_Demo project. Not affiliated with Royal Enfield. All emails, phone numbers and OTP codes are dummy data; no SMS or email is ever sent._

### At a glance

- **Stack:** TypeScript · Node.js 22 · Express 5 · React 19 (Vite) · MongoDB · Redis · Amazon SQS (ElasticMQ locally) · Nginx · Docker Compose · k6
- **Core idea:** every purchase is decided by **one atomic Redis script**. Losers never touch the database.
- **Stress result:** ~5,550 purchase attempts at ~1,100 req/s → **exactly 100 sold, 0 failed requests**, 7/7 integrity checks pass.
- **Tests:** 147 server tests (against real Redis, MongoDB and SQS) + 40 frontend tests.

### Contents

1. [Quick start](#1-quick-start)
2. [How it works](#2-how-it-works)
3. [Architecture](#3-architecture)
4. [How overselling and double-buying are prevented](#4-how-overselling-and-double-buying-are-prevented)
5. [API](#5-api)
6. [Design decisions and trade-offs](#6-design-decisions-and-trade-offs)
7. [What happens when things fail](#7-what-happens-when-things-fail)
8. [Running on AWS](#8-running-on-aws)
9. [Tests](#9-tests)
10. [Stress test](#10-stress-test)
11. [Project layout and future work](#11-project-layout-and-future-work)

---

## 1. Quick start

**You need:** Docker (with Compose v2). Node.js 22 is only needed to run the tests outside Docker.

```bash
docker compose up -d --build --wait     # starts everything (or: npm run stack:up)
open http://localhost:8080
```

This starts Nginx, two API servers, the order worker, Redis, MongoDB and ElasticMQ. The sale is live on first boot with 100 bikes.

### Try it (2 minutes)

| Step | Do this                                                                                                     | You should see                                          |
| ---- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 1    | Enter an email and a mobile number, press **Send code**                                                     | A 6-digit **demo code** on screen                       |
| 2    | Type the code, press **Verify**, then **Buy now**                                                           | _"It's yours."_ The bike grid shows 99 left             |
| 3    | Press **Not you?**, verify with a **new email but the same phone** (e.g. `098765 00001`), press **Buy now** | _"You've already booked one with this email or phone."_ |

**Start a fresh sale with a countdown:**

```bash
npm run sale:reset -- --stock 100 --start-in 60 --duration 10   # opens in 60 s, runs 10 min
```

<details>
<summary><b>Configuration (environment variables)</b></summary>

| Variable             | Default                       | Meaning                                                      |
| -------------------- | ----------------------------- | ------------------------------------------------------------ |
| `SALE_START`         | `2026-01-01T00:00:00.000Z`    | Sale opens (inclusive)                                       |
| `SALE_END`           | `2030-01-01T00:00:00.000Z`    | Sale closes (exclusive)                                      |
| `SALE_STOCK`         | `100`                         | Bikes available                                              |
| `TOKEN_SECRET`       | `local-demo-secret-change-me` | Signs rider passes and keys phone hashes. Change outside dev |
| `OTP_DEMO_MODE`      | `true`                        | Show the OTP on screen instead of sending SMS/email          |
| `RATE_LIMIT_PER_MIN` | `30`                          | Attempts per client IP, per minute                           |

All settings are validated at startup (`server/src/config.ts`). See `.env.example` for the full list.

</details>

---

## 2. How it works

![The story: verify before 12:00, buy at 12:00, demo scenarios](docs/images/architecture-story.png)

A rider goes through **two steps**:

**Step 1, before 12:00: verify (demo OTP)**

- The rider enters an email and mobile number and receives a 6-digit code. In this demo the code is shown on screen; in production it would be sent by SMS and email.
- Entering the code returns a **signed rider pass**, valid for 30 minutes.
- Phone numbers are **normalised** (`+91 98765 00001`, `098765 00001` and `9876500001` are the same number) and stored only as a **hash**.
- **Why before the sale?** At 12:00, SMS and email providers would be the bottleneck. Verifying early keeps the rush on the fast path.

**Step 2, at 12:00: buy (one atomic decision)**

- **Buy now** sends the rider pass. Redis answers in under a millisecond with one of:
  - `SECURED`
  - `ALREADY_PURCHASED`
  - `SOLD_OUT`
  - `NOT_STARTED` / `ENDED`
- If secured, the order goes onto a **queue**, and a **worker** saves it to MongoDB.
- The rider can press **Check my order** to see `PENDING` (being saved) or `CONFIRMED`.

---

## 3. Architecture

![Local architecture: Nginx, two API servers, Redis, ElasticMQ, worker, MongoDB](docs/images/architecture-local.png)

| Component        | Job                                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------- |
| **Nginx**        | Serves the React app; spreads API traffic across two API servers; skips a dead one       |
| **API (×2)**     | Stateless. Demo OTP, rider-pass check, rate limit, the Redis gate, publishing orders     |
| **Redis**        | The single point of decision. Runs every purchase as one atomic Lua script               |
| **SQS queue**    | Holds secured orders so the database is never on the hot path                            |
| **Order worker** | Saves orders to MongoDB; retries with backoff; failed messages go to a dead-letter queue |
| **MongoDB**      | The booking register. Unique indexes on email _and_ phone are the last safety net        |

The editable source of all three diagrams is [`docs/architecture.drawio`](docs/architecture.drawio) (open it at [app.diagrams.net](https://app.diagrams.net)).

---

## 4. How overselling and double-buying are prevented

### The Redis gate: one script, one atomic step

Redis runs scripts one at a time, so these four checks happen as **one indivisible step**, however many API servers and riders there are:

1. Is the sale open? This uses Redis's own clock, so servers never disagree about the time.
2. Has this **email** already booked?
3. Has this **phone** already booked?
4. Is there a bike left? → take it and record the email and phone.

There is no "read stock, then write stock" gap, so two riders can never take the last bike.

### One per rider: what is blocked

| Attempt                                 | Result                                   |
| --------------------------------------- | ---------------------------------------- |
| Same email again                        | `ALREADY_PURCHASED`                      |
| **New email, same phone**               | `ALREADY_PURCHASED` (phone already used) |
| Same email, new phone                   | `ALREADY_PURCHASED` (email already used) |
| Same phone written differently          | `ALREADY_PURCHASED` (normalised first)   |
| 20 different emails, one phone, at once | exactly **1** `SECURED`                  |

**Honest limit:** someone with several SIM cards _and_ several email addresses can still try. Full protection needs ID checks (KYC) or payment-card matching (see [future work](#11-project-layout-and-future-work)).

### Three layers of defence

| Layer                       | What it guarantees                                                           |
| --------------------------- | ---------------------------------------------------------------------------- |
| 1. Redis Lua gate           | No oversell; one per email and per phone; sale window enforced               |
| 2. Claim / release protocol | A bike can never be both handed back and saved as an order                   |
| 3. MongoDB unique indexes   | `(saleId, email)` and `(saleId, phoneHash)`: the database rejects duplicates |

<details>
<summary><b>Claim / release and the reconciler, in detail</b></summary>

**Claim / release.** If sending the order to the queue fails, the API gives the bike back (`release`). A send that _timed out_ may still have been delivered, though, and if the bike were then sold again, that old message would create a second order. To prevent this:

- the worker must **claim** the rider in Redis before saving the order;
- `release` **refuses** to give back a claimed bike.

Both are atomic Lua scripts, so exactly one wins:

- release first → the worker's claim fails → the message is dropped (no order);
- claim first → release is refused → the API reports `SECURED` (the order is real).

**Reconciler.** If an API server crashes between securing a bike and sending the order, the rider holds a bike with no order. After every successful send, the API marks the rider as _published_. Every 60 s the worker releases only bikes older than 2 minutes that were never published, claimed or saved. A slow queue therefore never takes away a bike the rider was told they won.

</details>

---

## 5. API

| Method & path                       | Send                                  | Returns                                                                   |
| ----------------------------------- | ------------------------------------- | ------------------------------------------------------------------------- |
| `GET /api/sale`                     | none                                  | `{ saleId, status, startsAt, endsAt, totalStock, stockLeft, serverTime }` |
| `POST /api/otp/request`             | `{ email, phone }`                    | `{ maskedPhone, demoCode? }` (`demoCode` only in demo mode)               |
| `POST /api/otp/verify`              | `{ email, phone, code }`              | `{ pass, maskedPhone }`                                                   |
| `POST /api/purchases`               | header `Authorization: Bearer <pass>` | `{ result, userId }`, see below                                           |
| `GET /api/purchases/me`             | header `Authorization: Bearer <pass>` | `{ userId, status }`: `NONE` / `PENDING` / `CONFIRMED`                    |
| `GET /health/live`, `/health/ready` | none                                  | `200`; `ready` returns `503` if Redis or MongoDB is down                  |

**Purchase results:**

| HTTP | `result`              | Meaning                            |
| ---- | --------------------- | ---------------------------------- |
| 201  | `SECURED`             | The bike is yours                  |
| 409  | `ALREADY_PURCHASED`   | This email or phone already booked |
| 410  | `SOLD_OUT`            | All bikes booked                   |
| 403  | `NOT_STARTED`/`ENDED` | Outside the sale window            |

<details>
<summary><b>Error codes</b></summary>

| HTTP | `error`                                                                          | Meaning                               |
| ---- | -------------------------------------------------------------------------------- | ------------------------------------- |
| 400  | `INVALID_EMAIL`, `INVALID_PHONE`, `INVALID_CODE`, `CODE_EXPIRED`, `INVALID_JSON` | Fix the input                         |
| 401  | `VERIFICATION_REQUIRED`                                                          | Missing, forged or expired rider pass |
| 413  | `PAYLOAD_TOO_LARGE`                                                              | Request body over 1 KB                |
| 429  | `RATE_LIMITED`, `TOO_MANY_ATTEMPTS`                                              | Slow down / request a new code        |
| 503  | `SERVICE_UNAVAILABLE`                                                            | A dependency is down; safe to retry   |

</details>

---

## 6. Design decisions and trade-offs

| Decision                                             | Why                                                                                                                                                        | Trade-off                                                                                                          |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **Redis Lua gate** instead of a database-only design | A database-only design works, but every request fights over one hot document exactly when traffic peaks. Redis decides in memory, with no locks or retries | One more component, and Redis must stay in sync with MongoDB (handled by the queue, claim protocol and reconciler) |
| **Verify before the sale, signed pass during it**    | Keeps slow SMS/email providers out of the 12:00 rush; checking a pass is pure CPU                                                                          | A pass can't be revoked before it expires (30 min)                                                                 |
| **Queue between the API and the database**           | Only winners write, so writes are capped at stock. The queue adds resilience: if MongoDB is down, orders wait safely                                       | Eventual consistency: `PENDING` for a few ms before `CONFIRMED`                                                    |
| **SQS (ElasticMQ locally)**                          | Same AWS SDK code locally and in production; only `SQS_ENDPOINT` changes                                                                                   | At-least-once delivery, so every worker step is idempotent                                                         |
| **Fail closed, fail fast**                           | If Redis is down or hung: `503` in ~0.5 s. Every dependency call has a timeout                                                                             | Riders see "try again" during an outage, which beats overselling                                                   |
| **Stateless API servers**                            | Add servers freely; Nginx locally, a load balancer on AWS                                                                                                  | Shared state lives in Redis                                                                                        |
| **Ports and adapters**                               | Business logic depends only on small interfaces; Redis, SQS, MongoDB and OTP live in swappable adapters                                                    | Slightly more files; tests swap in in-memory fakes                                                                 |

**Known limitations**

- If Redis ever loses its data (AOF persistence makes this unlikely), stock is rebuilt from MongoDB. Orders still in the queue at that moment would be counted as available. On AWS, a Multi-AZ ElastiCache replica covers this.
- The OTP is a demo: codes are shown on screen.
- One product, as the brief specifies. The Redis key layout `sale:{id}:*` already supports more.

---

## 7. What happens when things fail

| Failure                              | What happens                                                                                         |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| An API server crashes                | Nginx sends traffic to the other one (tested under load)                                             |
| The worker crashes                   | Unfinished messages reappear on the queue and are processed again                                    |
| MongoDB is down                      | Purchases still succeed. Orders wait in the queue (retry backoff 30 s → 5 min, ~75 min of tolerance) |
| Redis is down or hung                | `503` within ~0.5 s; recovers automatically                                                          |
| SQS delivers a message twice         | Claim is idempotent and the unique indexes ignore duplicates                                         |
| SQS send times out but was delivered | Claim/release ensures exactly one outcome                                                            |
| An API server crashes mid-purchase   | The reconciler returns the bike after 2 minutes                                                      |
| A message keeps failing              | It goes to `orders-dlq` after 20 attempts; `npm run orders:redrive` moves it back once fixed         |

---

## 8. Running on AWS

![The same design on AWS](docs/images/architecture-aws.png)

The application code stays the same; only infrastructure and configuration change.

| Local                     | AWS                                                             |
| ------------------------- | --------------------------------------------------------------- |
| Nginx                     | CloudFront (React from S3) + Application Load Balancer          |
| API and worker containers | ECS Fargate (API scales on CPU/requests, worker on queue depth) |
| Redis                     | ElastiCache for Redis, Multi-AZ                                 |
| ElasticMQ                 | Amazon SQS + dead-letter queue (unset `SQS_ENDPOINT`)           |
| MongoDB                   | MongoDB Atlas or Amazon DocumentDB, via PrivateLink             |
| Demo OTP sender           | Amazon SNS (SMS) + Amazon SES (email); `OTP_DEMO_MODE=false`    |
| `.env` / `TOKEN_SECRET`   | Secrets Manager / SSM Parameter Store                           |
| API rate limiting         | AWS WAF rate-based rules at the edge                            |
| Logs (pino JSON)          | CloudWatch Logs, metrics and alarms; X-Ray tracing              |

---

## 9. Tests

```bash
npm ci
npm run infra:up                    # Redis, MongoDB, ElasticMQ for integration tests
npm test                            # server + web
npm run lint && npm run typecheck
```

| Suite                     | What it proves                                                                                                                                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server/test/unit`        | Phone normalisation, rider pass, sale status, OTP, purchase, reconciler, worker retries, integrity checks                                                                                                                             |
| `server/test/integration` | Against **real** Redis, MongoDB and SQS: 500 buyers for 50 bikes → exactly 50; 20 emails on one phone → exactly 1; unique indexes under concurrency; hung-dependency timeouts; the full HTTP API; purchase → queue → worker → MongoDB |
| `web/src`                 | Verify flow (demo code, wrong code, bad phone), Buy states, double-click protection, every message, countdown, bike grid                                                                                                              |

CI (`.github/workflows/ci.yml`) runs format check, lint, typecheck, all tests against real containers, and the build.

---

## 10. Stress test

The stress test uses [k6](https://k6.io) and runs inside Docker, so nothing needs installing.

```bash
npm run stress:up                                              # stack with per-IP rate limit off (all k6 traffic is one IP)
npm run sale:reset -- --stock 100 --start-in 0 --duration 15   # fresh sale, open now
npm run stress                                                 # verify phase, then the 12:00 rush
npm run stress:verify                                          # check invariants in Redis, MongoDB and the queues
```

### What it does

1. **Verify phase:** 5,100 riders complete the demo OTP flow and receive rider passes, as real riders would before 12:00.
2. **The rush:** ~5,550 purchase attempts in ~5 s, from three scenarios at once:
   - **storm:** 5,000 unique riders at 1,000 requests/second;
   - **duplicates:** 50 riders each pressing **Buy** 10 times at the same instant;
   - **phone reuse:** the same 50 phones with a **second email**, which must never win a second bike.

### Pass criteria

- **k6 thresholds:** exactly 100 secured, zero unexpected responses (5xx, 401, timeouts), every response has a known result, storm p95 < 1 s.
- **`stress:verify`:** waits for the queue to drain, then checks:

| Invariant                | Check                               |
| ------------------------ | ----------------------------------- |
| No oversell              | orders ≤ stock                      |
| One order per email      | distinct emails = orders            |
| One order per phone      | distinct phone hashes = orders      |
| Stock conserved          | orders + stock left = total         |
| Every secured bike saved | buyers in Redis = orders in MongoDB |
| Queue drained            | 0 messages left                     |
| Nothing dead-lettered    | DLQ empty                           |

### Results (MacBook, Docker Desktop, 100 bikes)

| Metric                    | Result                                                |
| ------------------------- | ----------------------------------------------------- |
| Riders verified           | 5,100                                                 |
| Purchase attempts         | ~5,550 at ~1,100 req/s                                |
| Secured                   | **exactly 100**                                       |
| Already booked / sold out | ~500 / ~4,950 (includes all 50 second-email attempts) |
| Failed requests           | **0**                                                 |
| Latency                   | median < 1 ms; storm p95 135–540 ms across runs       |
| Integrity checks          | **7 / 7 pass**                                        |

**With an API server killed mid-test** (`docker compose kill api1`): still exactly 100 secured and every integrity check passes. The ~0.2% of requests in flight on the killed server got `502`. Nginx deliberately doesn't resend a purchase, the rider sees "try again", and retrying is safe.

<details>
<summary><b>Bottlenecks found and fixed during stress testing</b></summary>

- **Connection backlog.** The opening burst overflowed the default TCP accept backlog (511) in Nginx and Node, causing ~1 s connection retries (p95 1.27 s while the median was 2 ms). Raising it to 4096 fixed it.
- **The load generator itself.** Handing 5,100 rider passes to every k6 virtual user copied them about 1,000 times and saturated the machine: the server used under 10% CPU while k6 used ~490%. A separate verify phase writes the passes once, and k6's `SharedArray` shares them read-only.

</details>

To tune the load, use `STRESS_USERS` and `STRESS_RATE`, e.g. `STRESS_USERS=20000 STRESS_RATE=2000 npm run stress`. Use the same stock in `sale:reset -- --stock N` and `SALE_STOCK=N` so the threshold matches.

---

## 11. Project layout and future work

```
server/            Express API + order worker (one image, two entry points)
  src/domain/      Pure rules: sale status, email, phone normalisation, rider pass
  src/ports/       Interfaces the business logic depends on
  src/services/    Purchase, sale status, OTP, reconciler
  src/infra/       Redis (Lua), MongoDB, SQS and demo OTP adapters
  src/http/        Routes, rider-pass auth, error mapping, rate limiting
  src/worker/      Queue consumer
  src/scripts/     Sale reset, integrity verification, DLQ redrive
web/               React app (Vite)
infra/             Nginx and ElasticMQ config
stress/            k6 verify phase and purchase rush
docs/              Architecture diagram (draw.io) and exported images
```

**Future work**

- Real OTP delivery (Amazon SNS + SES), plus ID checks (KYC) or payment-card matching to stop riders with several SIMs
- A payment step (e.g. Stripe) with a reservation timeout that releases unpaid bikes
- Infrastructure as code (Terraform/CDK) for the AWS layout; Kubernetes manifests if preferred over ECS
- A metrics endpoint (Prometheus/OpenTelemetry) for queue depth, gate latency and outcome counts
