/** Pure Telegram HTML renderer for a Videre verdict. No bot runtime, limits, keys, or anti-flood. */
import { escapeHtml, htmlLink } from "./escape";
import { telegramLang, tg, type TelegramLang } from "./i18n";

export interface TelegramFlag {
  flag?: string;
  evidence?: string | null;
  severity?: string;
  label?: string;
  source?: string | null;
}

export interface TelegramCoverage {
  complete?: boolean;
  reason?: string | null;
  unknown_sources?: string[];
}

export interface TelegramFourmeme {
  status?: "on_curve" | "graduated" | string;
  progressPct?: number | null;
  on_curve?: boolean;
  liquidity_added?: boolean;
  curve_progress_pct?: number | null;
}

export type TelegramCheckKind = "token" | "wallet" | "url" | "sim" | string;

export interface FormatFinalInput {
  kind?: TelegramCheckKind;
  chain?: string | null;
  address?: string | null;
  target?: string | null;
  txHash?: string | null;
  name?: string | null;
  symbol?: string | null;
  /** Engine draft: HARD PASS, WATCH, NO HARD FLAGS / NO MAJOR FLAGS, UNKNOWN, … */
  verdict?: string | null;
  incomplete?: boolean;
  flags?: TelegramFlag[];
  coverage?: TelegramCoverage;
  fourmeme?: TelegramFourmeme | null;
  /** Absolute report URL. If omitted, `site` + kind/address is used to build one. */
  reportUrl?: string | null;
}

export interface FormatFinalOptions {
  lang?: string;
  /** Site origin used when `reportUrl` is not set, e.g. "https://viderechek.io". */
  site?: string;
  /** Optional trim. Callers may pass TELEGRAM_MAX_MESSAGE_CHARS. Omitted = no trim. */
  maxChars?: number;
  /** How many flags to list before a "+N more" line. Default 8. Not a quota. */
  flagLimit?: number;
}

const FLAG_RULES: [string, string][] = [
  ["honeypot with same creator", "flag_creator_honeypots"],
  ["creator made honeypot", "flag_creator_honeypots"],
  ["cannot sell all", "flag_cannot_sell_all"],
  ["can take back ownership", "flag_take_back_ownership"],
  ["owner change balance", "flag_owner_balance"],
  ["owner can change", "flag_owner_balance"],
  ["extreme sell tax", "flag_extreme_sell_tax"],
  ["high sell tax", "flag_high_sell_tax"],
  ["sell tax", "flag_sell_tax"],
  ["slippage modifiable", "flag_tax_modifiable"],
  ["personal slippage", "flag_tax_modifiable"],
  ["is honeypot", "flag_honeypot"],
  ["honeypot", "flag_honeypot"],
  ["is mintable", "flag_mintable"],
  ["mintable", "flag_mintable"],
  ["is blacklisted", "flag_blacklist"],
  ["blacklist", "flag_blacklist"],
  ["transfer pausable", "flag_pause"],
  ["pausable", "flag_pause"],
  ["is proxy", "flag_proxy"],
  ["hidden owner", "flag_hidden_owner"],
  ["trading cooldown", "flag_cooldown"],
  ["cooldown", "flag_cooldown"],
  ["lp unlocked", "flag_lp_unlocked"],
  ["liquidity unlocked", "flag_lp_unlocked"],
  ["lp withdrawn", "flag_lp_withdrawn"],
  ["liquidity pulled", "flag_lp_withdrawn"],
  ["rugged", "flag_rugged"],
  ["rug pull", "flag_rugged"],
  ["dust liquidity", "flag_dust_liquidity"],
  ["thin book", "flag_thin_book"],
  ["brand-new", "flag_brand_new_pairs"],
  ["brand new", "flag_brand_new_pairs"],
  ["phishing", "flag_phishing"],
  ["lookalike", "flag_lookalike"],
  ["look-alike", "flag_lookalike"],
  ["impersonat", "flag_impersonation"],
  ["closed source", "flag_closed_source"],
  ["not verified", "flag_closed_source"],
  ["serial deployer", "flag_serial_deployer"],
  ["launch sniper", "flag_launch_snipers"],
  ["holders siphoned", "flag_holders_siphoned"],
  ["fake airdrop", "flag_fake_airdrop"],
  ["airdrop-scam", "flag_fake_airdrop"],
  ["dead tape", "flag_dead_tape"],
  ["four.meme curve", "flag_fourmeme_curve"],
  ["fourmeme curve", "flag_fourmeme_curve"],
  ["on the four.meme", "flag_fourmeme_curve"],
];

const COVERAGE_KEYS: Record<string, string> = {
  incomplete: "cov_incomplete",
  timeout: "cov_timeout",
  source_error: "cov_source_error",
  goplus: "cov_goplus",
  funder: "cov_funder",
  first_funder: "cov_funder",
};

export function shortAddr(addr: string): string {
  const s = addr || "";
  if (s.length <= 12) return s;
  return `${s.slice(0, 6)}…${s.slice(-4)}`;
}

/** Same public paths the website uses. Job ids are not report ids. */
export function reportPath(site: string, kind: string, fields: { chain?: string | null; address?: string | null; target?: string | null; txHash?: string | null }): string {
  const base = (site || "").replace(/\/+$/, "");
  if (kind === "token") return `${base}/r/${fields.chain || "auto"}/${fields.address || ""}`;
  if (kind === "wallet") {
    const q = new URLSearchParams({ address: fields.address || "", chain: fields.chain || "auto" });
    return `${base}/wallet?${q}`;
  }
  if (kind === "url") return `${base}/r/url/${encodeURIComponent(fields.target || "")}`;
  if (kind === "sim") {
    const q = new URLSearchParams({ tx: fields.txHash || "", chain: fields.chain || "eth" });
    return `${base}/simulate?${q}`;
  }
  return base;
}

export function flagTitle(flag: string, lang: TelegramLang | string): string {
  const raw = (flag || "").toLowerCase();
  for (const [needle, key] of FLAG_RULES) {
    if (raw.includes(needle)) return tg(lang, key);
  }
  return flag || "";
}

export function flagClass(flag: TelegramFlag): "FACT" | "INFERENCE" | "UNKNOWN" {
  const raw = String(flag.label || "").toUpperCase();
  if (raw === "HARD" || raw === "FACT") return "FACT";
  if (raw === "INFERENCE" || raw === "HEURISTIC") return "INFERENCE";
  if (raw === "UNKNOWN") return "UNKNOWN";
  const text = `${flag.flag || ""} ${flag.evidence || ""}`;
  if (/INFERENCE/i.test(text) || /\b(cluster|mother wallet)\b/i.test(text)) return "INFERENCE";
  if (/UNKNOWN/.test(text)) return "UNKNOWN";
  return "FACT";
}

function verdictLine(verdict: string | null | undefined, incomplete: boolean | undefined, lang: TelegramLang): string {
  const v = (verdict || "").toUpperCase().replace(/[_-]+/g, " ").trim();
  const isAvoid = /\bHARD PASS\b/.test(v) || v === "AVOID";
  const isWatch = /\bWATCH\b/.test(v);
  const isClear = /\bNO HARD FLAGS\b/.test(v) || /\bNO MAJOR FLAGS\b/.test(v);
  if (isAvoid) return tg(lang, "verdict_avoid");
  if (isWatch || (incomplete && isClear)) return tg(lang, "verdict_watch");
  if (isClear) return tg(lang, "verdict_no_hard");
  return tg(lang, "verdict_unknown");
}

function fourmemeLine(fm: TelegramFourmeme | null | undefined, lang: TelegramLang): string | null {
  if (!fm) return null;
  const onCurve = fm.status === "on_curve" || fm.on_curve === true || (fm.status !== "graduated" && fm.liquidity_added === false);
  const pct = fm.progressPct ?? fm.curve_progress_pct;
  const hasPct = typeof pct === "number" && Number.isFinite(pct);
  if (onCurve) return hasPct ? tg(lang, "fourmeme_on_curve", { pct: Math.round(pct as number) }) : tg(lang, "fourmeme_on_curve_nopct");
  if (fm.status === "graduated" || fm.on_curve === false || fm.liquidity_added === true) return tg(lang, "fourmeme_graduated");
  return null;
}

function coverageLine(cov: TelegramCoverage | undefined, incomplete: boolean | undefined, lang: TelegramLang): string | null {
  if (!cov && !incomplete) return null;
  const complete = cov?.complete === true && !incomplete;
  if (complete) return tg(lang, "coverage_complete");
  const reasonKey = (cov?.reason || (incomplete ? "incomplete" : "")).toLowerCase();
  const mapped = COVERAGE_KEYS[reasonKey];
  const reason = mapped ? tg(lang, mapped) : (cov?.reason ? String(cov.reason) : tg(lang, "cov_incomplete"));
  return tg(lang, "coverage_incomplete", { reason });
}

function entityTitle(input: FormatFinalInput): string {
  const name = (input.name || "").trim();
  const symbol = (input.symbol || "").trim();
  if (name && symbol) return `${name} (${symbol})`;
  if (name) return name;
  if (symbol) return symbol;
  if (input.kind === "url") return input.target || "";
  if (input.kind === "sim") return input.txHash || "";
  return input.address ? shortAddr(input.address) : "";
}

const SEV_ORDER: Record<string, number> = { critical: 0, high: 1, medium: 2, info: 3 };

/**
 * Render a final-verdict Telegram message as HTML (`parse_mode=HTML`).
 * Callers send the string; this module does not talk to Telegram.
 */
export function formatFinal(input: FormatFinalInput, opts: FormatFinalOptions = {}): string {
  const lang = telegramLang(opts.lang);
  const lines: string[] = [];
  const title = entityTitle(input);
  const chain = (input.chain || "").trim();
  const head = [escapeHtml(verdictLine(input.verdict, input.incomplete, lang))];
  if (title) head.push(`<b>${escapeHtml(title)}</b>`);
  if (chain) head.push(`<code>${escapeHtml(chain)}</code>`);
  lines.push(head.join(" · "));

  const badge = fourmemeLine(input.fourmeme, lang);
  if (badge) lines.push(escapeHtml(badge));

  const cov = coverageLine(input.coverage, input.incomplete, lang);
  if (cov) lines.push(escapeHtml(cov));

  const flags = [...(input.flags || [])].sort((a, b) => (SEV_ORDER[(a.severity || "info").toLowerCase()] ?? 9) - (SEV_ORDER[(b.severity || "info").toLowerCase()] ?? 9));
  const limit = opts.flagLimit ?? 8;
  if (flags.length === 0) {
    lines.push(escapeHtml(tg(lang, "no_signals")));
  } else {
    lines.push(escapeHtml(tg(lang, "signals")));
    const classes = new Set<string>();
    const shown = flags.slice(0, limit);
    for (const f of shown) {
      const cls = flagClass(f);
      classes.add(cls);
      const sev = (f.severity || "").toLowerCase();
      const sevLabel = sev ? tg(lang, `sev_${sev}` as "sev_critical") : "";
      const prefix = sevLabel ? `${sevLabel} · ` : "";
      lines.push(`• ${escapeHtml(prefix + flagTitle(f.flag || "", lang))}`);
    }
    if (flags.length > shown.length) lines.push(escapeHtml(tg(lang, "flags_more", { n: flags.length - shown.length })));
    if (classes.size) lines.push(escapeHtml(tg(lang, "classes", { c: [...classes].join(", ") })));
  }

  const site = (opts.site || "").replace(/\/+$/, "");
  const url = input.reportUrl || (site ? reportPath(site, input.kind || "token", input) : "");
  if (url) {
    const link = htmlLink(url, url.replace(/^https?:\/\//, ""));
    lines.push(tg(lang, "full_report", { link }));
  }

  lines.push(escapeHtml(tg(lang, "disclaimer")));

  let text = lines.join("\n");
  if (opts.maxChars && opts.maxChars > 0 && text.length > opts.maxChars) {
    const cut = opts.maxChars - 1;
    text = `${text.slice(0, cut > 0 ? cut : 0)}…`;
  }
  return text;
}
