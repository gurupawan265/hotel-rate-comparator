# Hotel Rate Comparator

A full-stack hotel rate comparator powered by Temporal workflows. The backend calls two mock hotel supplier endpoints in parallel, handles retries/timeouts/errors/cancellation through Temporal, and returns the cheapest available hotel rate to the React frontend.

## Request Flow

`React (Vite, :5173) -> Express (/api/search-hotels, :4000) -> Temporal workflow (searchHotelsWorkflow) -> two supplier activities (fetchSupplierA, fetchSupplierB) -> mock supplier endpoints (/supplierA/hotels, /supplierB/hotels)`

## Prerequisites

- **Node.js** (v20+ recommended; tested on v25) and **npm**
- **Temporal CLI** (`temporal server start-dev`) for running the local Temporal dev server

## Setup

Install dependencies for both `backend` and `frontend` from the repository root:

```bash
npm run install:all
```

## Running Locally

Start each service in its own terminal from the repository root:

1. **Temporal dev server** (gRPC on `localhost:7233`, Web UI on `http://localhost:8233`):
   ```bash
   temporal server start-dev
   ```
2. **Backend API & mock suppliers** (`http://localhost:4000`):
   ```bash
   npm run backend
   ```
3. **Temporal worker** (task queue `hotel-search`):
   ```bash
   npm run worker
   ```
4. **Frontend** (`http://localhost:5173`):
   ```bash
   npm run frontend
   ```

The frontend calls `POST http://localhost:4000/api/search-hotels` directly (no Vite proxy) so aborting a request reaches the Express backend and triggers `handle.cancel()` on the Temporal workflow.

## Environment Variables

Backend configuration defaults (`backend/src/config.ts`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | Express server port |
| `TEMPORAL_ADDRESS` | `localhost:7233` | Temporal server gRPC address |
| `SUPPLIER_BASE_URL` | `http://localhost:4000` | Base URL called by supplier activities |
| `TASK_QUEUE` | `hotel-search` | Temporal task queue name |

### Mock Supplier Modes

`SUPPLIER_A_MODE` and `SUPPLIER_B_MODE` are read on every request to `/supplierA/hotels` and `/supplierB/hotels`:

| Mode | Behavior |
| --- | --- |
| `normal` (default) | Responds immediately with 3 static hotels |
| `delay` | Responds after 3s (timer cleared on disconnect) |
| `timeout` | Responds after 10s (timer cleared on disconnect) |
| `empty` | Responds with `[]` |
| `error` | Responds with HTTP `500` |
| `flaky` | Fails with HTTP `500` twice, succeeds on the 3rd call, then repeats |

**Git Bash / bash:**

```bash
SUPPLIER_A_MODE=delay SUPPLIER_B_MODE=delay npm run backend
```

**PowerShell:**

```powershell
$env:SUPPLIER_A_MODE="delay"; $env:SUPPLIER_B_MODE="delay"; npm run backend
```

## Running Tests

Run the full Jest test suite (unit, workflow, and API tests) from the repository root:

```bash
npm test
```

> Note: The workflow tests use `TestWorkflowEnvironment.createTimeSkipping()` and run with Node's `--experimental-vm-modules` flag (already configured in `backend/package.json`). The first run downloads the Temporal test server binary if it is not already cached.

Type checks and build:

```bash
npm --prefix backend run typecheck
npm --prefix frontend run typecheck
npm --prefix backend run build
npm --prefix frontend run build
```

### Scenario Test Coverage

| Assessment Scenario | Test File | Test Name |
| --- | --- | --- |
| Supplier A cheaper | `backend/tests/workflows.test.ts` | `1. Supplier A cheaper returns A` |
| Supplier B cheaper | `backend/tests/workflows.test.ts` | `2. Supplier B cheaper returns B` |
| Both return same rate | `backend/tests/workflows.test.ts` | `3. Same rate returns Supplier A` |
| Supplier A fails, B succeeds | `backend/tests/workflows.test.ts` | `4. A fails, B succeeds returns B` |
| Both fail | `backend/tests/workflows.test.ts` | `5. Both fail returns error type AllSuppliersFailed` |
| One returns empty | `backend/tests/workflows.test.ts` | `6. One returns empty uses the other` |
| Both return empty | `backend/tests/workflows.test.ts` | `7. Both empty returns "No hotels found"` |
| One supplier takes >5s | `backend/tests/workflows.test.ts` | `8. One supplier takes >5s: slow activity is cancelled and other result is returned` |
| Supplier A fails 2x before success | `backend/tests/workflows.test.ts` | `9. A fails twice then succeeds: succeeds with 3 attempts` |
| User cancels mid-way | `backend/tests/workflows.test.ts` | `10. Cancel mid-way: workflow fails with CancelledFailure and activities observe cancel` |

Additional coverage:
- `backend/tests/selectBest.test.ts` — unit tests for `selectBestHotel` (empty list, cheapest selection, Supplier A tie-break, lowest `hotelId` tie-break).
- `backend/tests/api.test.ts` — API tests for `createApp` (`400` on missing/invalid/reversed dates, `502` on `AllSuppliersFailed`, and `handle.cancel()` on client disconnect).

## Assumptions

- The 5s limit is per supplier and covers all retries (`CancellationScope.withTimeout('5s', ...)` around each `proxyActivities` call with `maximumAttempts: 3`).
- Price ties are broken in favor of `Supplier A`, then by lowest `hotelId`.
- If one supplier fails and the other returns an empty list, the workflow returns `{ hotel: null, message: 'No hotels found' }`.
- `city`, `checkIn`, and `checkOut` are validated and passed through to the workflow and mock supplier endpoints, but the mock suppliers return static hotel lists.

## Known Limitations

- Mock supplier endpoints run in the same Express process as `/api/search-hotels`.
- No authentication, database, or persistence.
- Configured for a local Temporal dev server only (`localhost:7233`).
