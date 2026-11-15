# Videre public HTTP API

This page describes the public contract the SDK client talks to. Pass your own deployment base URL into `createClient`. Nothing is hard-coded.

The client never signs, sends or approves anything and needs no API keys.

## One-shot checks

Long-running GET endpoints wait until the check finishes and return an envelope:

| Method | Path | Query |
|---|---|---|
| GET | `/api/v1/token` | `address`, `chain` (`auto` or a chain id such as `eth`, `bsc`, `tron`, …) |
| GET | `/api/v1/wallet` | `address`, `chain` |
| GET | `/api/v1/url` | `target` |
| GET | `/api/v1/cluster` | `address`, `chain`, optional `depth`, `max_nodes` |
| GET | `/api/v1/ticker` | `symbol` |

A finished envelope is documented in `docs/token-envelope.example.json` and typed as `Envelope` / `AnyEnvelope`.

## Start and poll

To stream progress instead of blocking on the GET:

1. `POST /api/v1/token/start`, `/api/v1/wallet/start` or `/api/v1/url/start` with the same query parameters as the GET (empty body).
2. The response is a job handle: `{ job, state, poll }`. `job` is 24 lowercase hex characters. `state` is `running` or `done`.
3. Poll `GET /api/v1/job/{id}` until `state` is `done`. This GET **never** starts a run. While `running`, the payload may include a prelim snapshot (`checking` or `checking_risk`). A prelim is not a verdict and is never a clearance.
4. When `state` is `done`, the job payload has **no** report envelope. Re-read the result with the original GET plus `saved=1` (for example `GET /api/v1/token?address=…&chain=…&saved=1`). That GET does not start a new run.

Other job states: `error` (optional `http` and `envelope`), `none` (unknown id). The SDK helpers `startToken` / `startWallet` / `startUrl`, `job`, and `startAndPoll*` follow this contract. Default poll delay is 700 ms (`DEFAULT_JOB_POLL_MS`); callers may pass `pollMs`.

## Simulate and signature decode

These are not start/job endpoints:

| Method | Path | Body |
|---|---|---|
| POST | `/api/v1/simulate/run?chain=` | JSON produced by `validateSimForm` (`call` / `raw` / `hash` modes on `eth`, `base`, `bsc`, `arbitrum`) |
| POST | `/api/v1/simulate/decode-signature` | `{ payload, chain, check_addresses }` — offline decode, nothing is signed or broadcast |

## Report fields the SDK renders

- Epistemic labels: `FACT`, `INFERENCE`, `UNKNOWN`.
- Section status: `OK` is the only clean status. `FAIL`, `NEEDS_KEY`, `PARTIAL` and anything else are treated as UNKNOWN.
- Incomplete reports: `verdict.incomplete` maps `NO MAJOR FLAGS` to `WATCH (INCOMPLETE)`.
- four.meme display (when the API includes it): `{ is_fourmeme, on_curve, liquidity_added, curve_progress_pct }`. `buildReport` / `parseFourmeme` turn this into a badge `{ status: "on_curve" | "graduated", progressPct }` and an optional `curve_progress_pct` metric. The SDK does not detect launchpads and does not ship detector addresses or selectors.

```json
{
  "fourmeme": {
    "source": "four.meme curve (onchain)",
    "status": "OK",
    "fetched_at": "2026-11-15T00:00:00+00:00",
    "data": {
      "is_fourmeme": true,
      "on_curve": false,
      "liquidity_added": true,
      "curve_progress_pct": 100
    }
  }
}
```

## Errors

Non-OK HTTP with an error envelope becomes `VidereApiError` (`status`, `envelope`). Validation or conflict responses from `/start` are also envelopes (not jobs).
