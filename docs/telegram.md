# Telegram verdict renderer

`formatFinal` builds a Telegram HTML message (`parse_mode=HTML`) from an already-computed verdict. It is a pure function: it does not talk to Telegram, does not apply anti-flood or quotas, and ships no bot tokens or runtime.

```ts
import { formatFinal, TELEGRAM_MAX_MESSAGE_CHARS } from "@videre/sdk";

const html = formatFinal(
  {
    kind: "token",
    chain: "bsc",
    address: "0x0000000000000000000000000000000000000001",
    name: "Example",
    symbol: "EXM",
    verdict: "WATCH",
    incomplete: false,
    flags: [{ flag: "thin book", severity: "high", label: "FACT" }],
    fourmeme: { status: "graduated", progressPct: 100 },
  },
  { lang: "en", site: "https://videre.example.com" },
);
```

- `lang` is `en` or `ru`. Flag titles are translated from the engine's English wording; unknown flags are left as-is.
- Each flag is classified as `FACT`, `INFERENCE` or `UNKNOWN` from the API `label` (and obvious wording). This is display-only.
- Wallet and simulate report URLs contain `&`. `htmlLink` HTML-escapes the `href` so a raw ampersand cannot break Telegram HTML.
- `TELEGRAM_MAX_MESSAGE_CHARS` is Telegram's documented 4096-character platform limit. The renderer does not apply it unless you pass `maxChars`.
- `reportPath(site, kind, fields)` builds the same public paths the website uses (`/r/{chain}/{address}`, `/wallet?…`, `/r/url/…`, `/simulate?…`). Job ids are not report ids.
