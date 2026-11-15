# Changelog

## 0.2.0

Aligned with the public Videre API as of site `735cde0` / engine `f036304`.

- Client: `POST /api/v1/{token,wallet,url}/start` and `GET /api/v1/job/{id}` polling, plus `startAndPoll*`. When a job is `done`, the report is re-read with `saved=1` (does not start a new run). Job ids are 24 hex characters. Prelim snapshots are `checking` / `checking_risk` only — never a verdict.
- Client: one-shot `wallet()`, `simulate()`, `decodeSignature()`. `chain` may be `auto` or `tron` where the API accepts them. Existing long GET helpers for token, URL, cluster and ticker are unchanged.
- Report types: section status documents `PARTIAL`; incomplete reports still map to `WATCH (INCOMPLETE)`.
- four.meme display badge (`on_curve` / `graduated`) and `curve_progress_pct` metric, plus translations in all 11 locales. Display fields only — no launchpad detector.
- Telegram HTML verdict renderer (`formatFinal`) with ru/en flag and verdict strings, HTML-escaped links, no bot runtime, keys or anti-flood.
- Docs: `docs/api.md`, `docs/telegram.md`.

## 0.1.0

Initial public SDK: report types, FACT / INFERENCE / UNKNOWN view models, GET-only client, input validation, 11 locales, React primitives.
