# System Architecture V2 — Performance Optimized Engine

## Overview

V2 is a **performance layer** on top of the existing V1 architecture. It does NOT change the frontend, API routes, database schema, or authentication — only the **verification engine internals**. The goal is to maximize throughput for large CSV batches (1,000–4,000+ emails) by eliminating sequential bottlenecks.

### What Changed (V1 → V2)

| Layer | V1 | V2 |
|---|---|---|
| Controller | 1 request → 1 worker | 1 request → split across all free workers |
| Worker domains | Sequential (1 domain group at a time) | 15 concurrent domain lanes |
| MX DNS lookups | Fresh lookup every time | In-memory cache (10-min TTL) |
| SMTP engine | Unchanged | Unchanged (V1 engine preserved) |
| MX profiles | Unchanged | Unchanged (V1 profiles preserved) |

---

## V2 High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                      APPLICATION                                    │
│                                                                     │
│  ┌────────────────────────────────────────────────────────────────┐ │
│  │              FRONTEND (React + TypeScript)                     │ │
│  │  UNCHANGED — same UI, same polling, same routes                │ │
│  └────────────────────────────────────────────────────────────────┘ │
│                              │                                      │
│                              ↓ HTTP Requests                        │
│  ┌────────────────────────────────────────────────────────────────┐ │
│  │           BACKEND (Node.js + Express.js)                       │ │
│  │  UNCHANGED — same REST API, same auth, same validation         │ │
│  └────────────────────────────────────────────────────────────────┘ │
│                              │                                      │
│                              ↓                                      │
│  ┌────────────────────────────────────────────────────────────────┐ │
│  │           V2 VERIFICATION CONTROLLER (controllerV2.js)         │ │
│  │  ┌──────────────────────────────────────────────────────────┐  │ │
│  │  │  NEW: Request Splitter (splitRequestByDomain)            │  │ │
│  │  │  - Groups emails by domain                               │  │ │
│  │  │  - Round-robin distributes across free workers           │  │ │
│  │  │  - Tracks chunks in pendingChunks Map                    │  │ │
│  │  └──────────────────────────────────────────────────────────┘  │ │
│  │  ┌──────────────────────────────────────────────────────────┐  │ │
│  │  │  NEW: Chunk Aggregator (handlePartialComplete)           │  │ │
│  │  │  - Merges results from all chunks                        │  │ │
│  │  │  - Completes only when ALL chunks done                   │  │ │
│  │  │  - Falls through to original completion logic            │  │ │
│  │  └──────────────────────────────────────────────────────────┘  │ │
│  │  - Job queue management (unchanged)                            │ │
│  │  - Worker health monitoring (unchanged)                        │ │
│  │  - Anti-greylisting retry (unchanged)                          │ │
│  └────────────────────────────────────────────────────────────────┘ │
│                              │                                      │
│            ┌─────────────────┼─────────────────┐                    │
│            ↓                 ↓                 ↓                    │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐              │
│  │  Worker 0    │  │  Worker 1    │  │  Worker 2/3  │              │
│  │  (chunk A)   │  │  (chunk B)   │  │  (chunk C/D) │              │
│  │              │  │              │  │              │              │
│  │  15 LANES    │  │  15 LANES    │  │  15 LANES    │              │
│  │  ┌─┐┌─┐┌─┐  │  │  ┌─┐┌─┐┌─┐  │  │  ┌─┐┌─┐┌─┐  │              │
│  │  │L││L││L│  │  │  │L││L││L│  │  │  │L││L││L│  │              │
│  │  │1││2││3│  │  │  │1││2││3│  │  │  │1││2││3│  │              │
│  │  └─┘└─┘└─┘  │  │  └─┘└─┘└─┘  │  │  └─┘└─┘└─┘  │              │
│  │  ... ×15     │  │  ... ×15     │  │  ... ×15     │              │
│  └──────────────┘  └──────────────┘  └──────────────┘              │
│            │                 │                 │                    │
│            ↓                 ↓                 ↓                    │
│  ┌────────────────────────────────────────────────────────────────┐ │
│  │          V2 MX DNS CACHE (getMXRecordsV2.js)                   │ │
│  │  - In-memory Map with 10-minute TTL                            │ │
│  │  - Auto-evicts oldest 1,000 when > 5,000 entries               │ │
│  │  - Cache hit = skip DNS lookup entirely                         │ │
│  └────────────────────────────────────────────────────────────────┘ │
│                              │                                      │
│                              ↓ Port 25 (SMTP)                      │
│  ┌────────────────────────────────────────────────────────────────┐ │
│  │          SMTP ENGINE (smtpVerificationSC.js — V1 UNCHANGED)    │ │
│  │  - Same timeout logic (15s flat)                                │ │
│  │  - Same EHLO/MAIL FROM/RCPT TO flow                            │ │
│  │  - Same reconnection logic                                      │ │
│  │  - Same error handling                                          │ │
│  └────────────────────────────────────────────────────────────────┘ │
│                              │                                      │
│                              ↓                                      │
│  ┌────────────────────────────────────────────────────────────────┐ │
│  │                DATABASE (SQLite + WAL) — UNCHANGED              │ │
│  └────────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────┘
```

---

## V2 File Map

```
backend/
├── index.js                             ← MODIFIED: imports controllerV2
│
├── data/
│   ├── stateVariables.js                ← V1 (untouched)
│   └── stateVariablesV2.js              ← V2: adds max_concurrent_groups: 15
│
├── functions/
│   ├── route_fns/verify/
│   │   ├── verificationResults.js       ← MODIFIED: imports controllerV2
│   │   └── verificationStatus.js        ← MODIFIED: imports controllerV2
│   │
│   └── verifier/
│       ├── controller.js                ← V1 (untouched)
│       ├── controllerV2.js              ← V2: request splitting + chunk aggregation
│       ├── verifierInstance.js           ← V1 (untouched)
│       ├── verifierInstanceV2.js         ← V2: 15-lane concurrent domain processing
│       │
│       └── utils/
│           ├── getMXRecords.js           ← V1 (untouched)
│           ├── getMXRecordsV2.js         ← V2: MX DNS cache with 10-min TTL
│           ├── smtpVerificationSC.js     ← V1 (used by both V1 and V2)
│           └── mxProcessingProfiles.js   ← V1 (used by both V1 and V2)
```

### Dependency Chain

```
index.js
  └── controllerV2.js
        └── verifierInstanceV2.js  (spawned as worker threads)
              ├── getMXRecordsV2.js        ← NEW: DNS cache
              ├── stateVariablesV2.js       ← NEW: max_concurrent_groups
              ├── smtpVerificationSC.js     ← ORIGINAL V1
              └── mxProcessingProfiles.js   ← ORIGINAL V1
```

---

## V2 Optimization #1 — Request Splitting (controllerV2.js)

### Problem (V1)
In V1, one CSV upload (e.g., 2,700 emails) is assigned to **1 worker**. The other 3 workers sit idle.

### Solution (V2)
When multiple workers are free, the controller **splits the request by domain** and assigns chunks to separate workers.

### How It Works

```
CSV Upload: 2,700 emails
     ↓
splitRequestByDomain()
     ↓
Step 1: Group by domain
  gmail.com     → 800 emails
  outlook.com   → 600 emails
  yahoo.com     → 400 emails
  company-a.com → 200 emails
  company-b.com → 150 emails
  ... 50 more domains
     ↓
Step 2: Sort domains by size (largest first)
     ↓
Step 3: Round-robin distribute across N free workers
  Worker 0: gmail.com (800) + company-e.com (50) + ...
  Worker 1: outlook.com (600) + company-f.com (40) + ...
  Worker 2: yahoo.com (400) + company-g.com (30) + ...
  Worker 3: company-a.com (200) + company-h.com (20) + ...
     ↓
All 4 workers process in parallel
     ↓
handlePartialComplete() aggregates chunk results
     ↓
When ALL chunks done → original completion logic runs
```

### Key Design Decisions

| Decision | Rationale |
|---|---|
| Same-domain emails stay together | They share MX servers — splitting them would cause duplicate SMTP connections |
| Sort by size before distributing | Largest domains first = better load balancing |
| Round-robin distribution | Simple, effective, avoids overloading any worker |
| Minimum 20 emails to split | Splitting 5 emails across 4 workers adds overhead for no gain |
| Fallback to 1 worker | If only 1 worker free, behaves exactly like V1 |

### Chunk Tracking

```javascript
// pendingChunks Map structure
pendingChunks.set(request_id, {
    totalChunks: 4,
    completedChunks: 0,
    results: new Map(),        // merged from all chunks
    greylistedEmails: [],      // merged from all chunks
    blacklistedEmails: [],     // merged from all chunks
    recheckRequired: [],       // merged from all chunks
    totalEmails: 2700,
    completedEmails: 0,
    response_url: "...",
});
```

---

## V2 Optimization #2 — Concurrent Domain Lanes (verifierInstanceV2.js)

### Problem (V1)
Inside each worker, domain groups are processed **sequentially**:
```
V1: google.com → wait → outlook.com → wait → company.com → wait → ...
```
Each SMTP connection involves 5–15 seconds of I/O wait. With 50 domain groups, this chains to 250–750 seconds.

### Solution (V2)
Process up to **15 domain groups concurrently** using async lanes:
```
V2: Lane 1: google.com ──────────→ company-d.com ──→ ...
    Lane 2: outlook.com ─────────→ company-e.com ──→ ...
    Lane 3: yahoo.com ───────────→ company-f.com ──→ ...
    Lane 4: company-a.com ───→ company-g.com ──→ ...
    ...
    Lane 15: company-n.com ──→ done
```

### Implementation

```javascript
async processOrgGroupsConcurrently(groups, ...) {
    const MAX_CONCURRENT = stateVariables.max_concurrent_groups || 15;
    let groupIndex = 0;  // shared counter

    const processNextGroup = async () => {
        while (true) {
            const currentIndex = groupIndex++;  // atomic in JS single-thread
            if (currentIndex >= groups.length) break;
            await this.processOrgGroup(groups[currentIndex], ...);
        }
    };

    const laneCount = Math.min(MAX_CONCURRENT, groups.length);
    const lanes = Array.from({ length: laneCount }, () => processNextGroup());
    await Promise.allSettled(lanes);
}
```

### Why 15 Lanes?

| Lanes | Behavior |
|---|---|
| 1 | Sequential (V1 behavior) |
| 5 | Good improvement, very safe |
| 15 | Sweet spot — maximizes I/O overlap without overwhelming the event loop |
| 50+ | Diminishing returns, risk of port exhaustion |

15 lanes means up to 15 simultaneous SMTP connections per worker × 4 workers = **60 concurrent SMTP connections** system-wide. Node.js handles this easily since it's all async I/O.

---

## V2 Optimization #3 — MX DNS Cache (getMXRecordsV2.js)

### Problem (V1)
Every email triggers a fresh DNS MX lookup. For 2,700 emails across 50 domains, that's 2,700 DNS queries — but only 50 unique domains.

### Solution (V2)
In-memory cache with TTL:

```javascript
const mxCache = new Map();
// Key: domain string
// Value: { records: [...], timestamp: Date.now() }

const CACHE_TTL = 10 * 60 * 1000;  // 10 minutes
const MAX_CACHE_SIZE = 5000;         // auto-evict at this limit
```

### Cache Flow

```
getMXRecords("gmail.com")
     ↓
Check cache: mxCache.get("gmail.com")
     ↓
HIT + not expired? → return cached records (0ms)
     ↓
MISS or expired? → DNS lookup → cache result → return
```

### Eviction Policy
- When cache exceeds 5,000 entries, **evict oldest 1,000** by insertion order
- Prevents unbounded memory growth across multiple CSV batches

---

## V2 Request Flow — Complete Picture

### Single Request (< 20 emails or 1 worker free)
```
Exactly same as V1 — no splitting, no chunking.
Controller assigns entire request to 1 worker.
```

### Bulk Request (> 20 emails, 2+ workers free)
```
CSV Upload: 2,700 emails
     ↓
Queue receives request
     ↓
controllerV2.checkQueue()
  - Finds 4 free workers
  - Calls splitRequestByDomain(request, 4)
  - Creates 4 chunks grouped by domain
     ↓
pendingChunks.set(request_id, { totalChunks: 4, ... })
     ↓
Assigns chunk to each worker:
  Worker 0 ← chunk[0] (gmail domains, ~700 emails)
  Worker 1 ← chunk[1] (outlook domains, ~650 emails)
  Worker 2 ← chunk[2] (yahoo domains, ~600 emails)
  Worker 3 ← chunk[3] (misc domains, ~750 emails)
     ↓
Each worker runs verifierInstanceV2:
  1. Quick verification (syntax, DNS, disposable)
  2. Group by MX organization
  3. processOrgGroupsConcurrently() — 15 lanes
  4. SMTP verification (same V1 engine)
  5. Send 'complete' message to controller
     ↓
controllerV2.handlePartialComplete()
  - Worker 2 finishes first → merge results, completedChunks=1
  - Worker 0 finishes → merge results, completedChunks=2
  - Worker 3 finishes → merge results, completedChunks=3
  - Worker 1 finishes → completedChunks=4 = totalChunks ✓
     ↓
All chunks done → fall through to original completion logic
  - Update verification_requests in DB
  - Calculate statistics
  - Send webhook if configured
  - Mark status: completed
```

---

## Performance Impact

### Theoretical Speedup

| Bottleneck | V1 Time | V2 Time | Speedup |
|---|---|---|---|
| 50 domain groups (sequential vs 15-lane) | 50 × 10s = 500s | ⌈50/15⌉ × 10s = 40s | **~12.5×** |
| 1 worker vs 4 workers | 500s | 125s per worker | **~4×** |
| DNS lookups (50 unique domains, 2700 emails) | 2700 queries | 50 queries + cache | **~54×** fewer DNS calls |

### Combined Effect
V1 for 2,700 emails: ~8–15 minutes
V2 for 2,700 emails: ~1–3 minutes (estimated)

> **Note**: Actual speed depends on SMTP server response times, network latency, greylisting, and how many unique domains are in the CSV.

---

## V2 Safety Guarantees

| Guarantee | How |
|---|---|
| No accuracy loss | Same SMTP engine (smtpVerificationSC.js), same profiles, same timeouts |
| No data loss | Chunk aggregation merges ALL results before completing |
| Graceful fallback | If only 1 worker free, behaves exactly like V1 |
| Original V1 preserved | All V1 files untouched — revert by changing 3 imports |
| No DB schema changes | Same tables, same queries, same results format |

---

## How to Revert to V1

Change 3 imports:

```diff
# backend/index.js (line 8)
- require('./functions/verifier/controllerV2');
+ require('./functions/verifier/controller');

# backend/functions/route_fns/verify/verificationResults.js (line 14)
- const controller = require('../../verifier/controllerV2');
+ const controller = require('../../verifier/controller');

# backend/functions/route_fns/verify/verificationStatus.js (line 12)
- const controller = require('../../verifier/controllerV2');
+ const controller = require('../../verifier/controller');
```

---

## Configuration (stateVariablesV2.js)

```javascript
max_concurrent_groups: 15  // Number of async SMTP lanes per worker
```

All other state variables (mx_domain, em_domain, sender_email, etc.) are inherited from the original stateVariables.js and remain unchanged.
