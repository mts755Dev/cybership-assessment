# Cybership Carrier Integration (Take-Home)

A TypeScript shipping carrier integration service that wraps the UPS Rating API for rate shopping. Built as a production-style module: extensible to more carriers (FedEx, USPS, DHL) and operations (labels, tracking, address validation) without rewriting existing code.

## Design decisions

- **Carrier-agnostic domain**  
  Callers work with `RateRequest` (origin, destination, package, optional service level) and `RateQuotesResponse` (normalized quotes). UPS request/response shapes are internal to the UPS carrier module.

- **Extensibility**  
  - **Carriers:** `RateProvider` interface; adding FedEx means implementing `RateProvider` and registering it. No changes to UPS code.  
  - **Operations:** Same idea: e.g. a `LabelProvider` interface and UPS/FedEx implementations. Rating stays in its own module.

- **Auth**  
  UPS OAuth 2.0 client-credentials: token acquisition, in-memory cache, and refresh when within a configurable buffer of expiry. Callers only call `getToken()`; 401 on a rate call clears the cache so the next call fetches a new token.

- **Configuration**  
  All secrets and URLs come from env (see `.env.example`). No hardcoded credentials.

- **Validation**  
  Zod schemas for domain types; rate requests are validated before any HTTP call. Invalid input yields `CarrierError` with `code: "VALIDATION_ERROR"`.

- **Errors**  
  Structured `CarrierError` (code, message, optional statusCode/details). Auth failures, 4xx/5xx, rate limiting, timeouts, and malformed responses are mapped to these codes; nothing is swallowed.

- **HTTP**  
  A small `HttpClient` abstraction is used for all outbound calls. The default implementation uses `fetch` with a timeout and maps `AbortError` to `CarrierError` with `code: "TIMEOUT"`. Tests inject a stub so no live API is needed.

## How to run

**Prerequisites:** Node 18+, npm (or yarn).

```bash
npm install
npm run build
npm test
```

Integration tests only:

```bash
npm run test:integration
```

**CLI (optional):** After `npm run build`, run `node dist/cli.js` (with `UPS_CLIENT_ID` and `UPS_CLIENT_SECRET` set) to get normalized quotes for a sample shipment. No args; it uses a fixed origin/destination/package.

**Using the service (no API key required for structure; real keys needed for live calls):**

```ts
import { createUpsRateProvider, loadConfig } from "cybership-carrier-integration";

// Load config from process.env (or pass env object)
loadConfig();

const provider = createUpsRateProvider();

const result = await provider.getRates({
  origin: { lines: ["123 Main St"], city: "Atlanta", stateOrProvince: "GA", postalCode: "30301", countryCode: "US" },
  destination: { lines: ["456 Oak Ave"], city: "New York", stateOrProvince: "NY", postalCode: "10001", countryCode: "US" },
  package: { weightLbs: 5, lengthInches: 10, widthInches: 8, heightInches: 6 },
  // serviceLevel: "03",  // optional; omit to shop all services
});

console.log(result.quotes);
```

Without `UPS_CLIENT_ID` / `UPS_CLIENT_SECRET`, `createUpsRateProvider()` will throw. For local dev you can point env at a stub or use the test suite.

## Project layout

- `src/domain/` — Domain types and Zod schemas (address, package, rate request, rate quote).
- `src/errors.ts` — `CarrierError` and helpers.
- `src/config/` — Env-based config.
- `src/http/client.ts` — HTTP abstraction and default fetch-based client (timeout → TIMEOUT error).
- `src/carriers/types.ts` — `RateProvider` and registry idea.
- `src/carriers/ups/` — UPS auth (OAuth + cache), request builder, response parser, rating service, and `UpsRateProvider`.
- `tests/integration/` — Integration tests with stubbed HTTP: request building, response parsing, auth lifecycle, 4xx/5xx/429, malformed response, validation, timeout.

## What I’d do with more time

- **Malformed JSON / timeout in integration tests**  
  Add a test where the stub returns non-JSON or hangs so we assert TIMEOUT/INVALID_RESPONSE from the real client path (or from a stub that mimics it).

- **Retries**  
  Optional retry with backoff for 5xx and 429, and optionally retry once on 401 after refreshing the token.

- **Logging / observability**  
  Structured logger and span-like context for request IDs so we can trace token acquisition and rate calls.

- **FedEx skeleton**  
  Add a `FedExRateProvider` that implements `RateProvider` and a placeholder client to show the same pattern.

- **CLI args / config file**  
  Extend `src/cli.ts` to accept origin/destination/package from args or a JSON file instead of a fixed sample.

- **Docker**  
  Dockerfile and optional docker-compose for running tests and a minimal app in a container.
