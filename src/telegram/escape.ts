/** HTML-escape helpers for Telegram Bot API parse_mode=HTML. */

const HTML_ESCAPE: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};

/** Escape text that will sit in a Telegram HTML body. Also escapes quotes so the result is safe in attributes. */
export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"]/g, (ch) => HTML_ESCAPE[ch] || ch);
}

/** Build an <a href="...">label</a> tag. The href is escaped so raw & in query strings cannot break Telegram HTML. */
export function htmlLink(href: string, label: string): string {
  return `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
}

/** Telegram's documented maximum message length (platform limit, not a Videre quota). Callers may apply it. */
export const TELEGRAM_MAX_MESSAGE_CHARS = 4096;
