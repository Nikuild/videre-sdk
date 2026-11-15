// Typed client for the Videre public HTTP API. Read-only: no keys, no wallet access, nothing is signed.
// Pass the base URL of a Videre deployment (e.g. "https://videre.example.com"). Nothing is hard-coded.
import type { AnyEnvelope, Envelope } from "./lib/envelope";
import { isEnvelope } from "./lib/envelope";
import type { Chain } from "./lib/chains";
import type { SimBody } from "./lib/simulate";
import { type JobStatus, isJobStatus } from "./lib/job";

export type { JobState, JobStatus, JobPrelim, JobPrelimFlag, JobPrelimKind, JobPrelimPayload } from "./lib/job";
export { isJobStatus, prelimKind } from "./lib/job";

export const JOB_ID_RE = /^[0-9a-f]{24}$/;
/** Default delay between GET /api/v1/job/{id} polls. Not a server-imposed limit. */
export const DEFAULT_JOB_POLL_MS = 700;

export interface VidereClientOptions {
  baseUrl: string;
  fetch?: typeof fetch;
  /** Timeout for long one-shot GETs and for POST .../start (those may run a full check). */
  timeoutMs?: number;
  /** Timeout for a single GET /api/v1/job/{id}. */
  jobTimeoutMs?: number;
  /** Delay between job polls used by startAndPoll*. */
  pollMs?: number;
}

export class VidereApiError extends Error {
  constructor(message: string, readonly status: number, readonly envelope?: AnyEnvelope, readonly job?: JobStatus) {
    super(message);
    this.name = "VidereApiError";
  }
}

function qs(params: Record<string, string | number | boolean | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}

export function createClient(opts: VidereClientOptions) {
  const base = opts.baseUrl.replace(/\/+$/, "");
  const f = opts.fetch ?? globalThis.fetch;
  const timeoutMs = opts.timeoutMs ?? 330_000;
  const jobTimeoutMs = opts.jobTimeoutMs ?? 15_000;
  const pollMs = opts.pollMs ?? DEFAULT_JOB_POLL_MS;

  async function readBody(res: Response): Promise<unknown> {
    return res.json().catch(() => null);
  }

  async function getEnvelope<T extends AnyEnvelope | Envelope>(
    path: string,
    params: Record<string, string | number | boolean | undefined>,
    timeout = timeoutMs,
  ): Promise<T> {
    const res = await f(`${base}${path}${qs(params)}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(timeout) });
    const body: unknown = await readBody(res);
    if (!isEnvelope(body)) throw new VidereApiError(`unexpected response (${res.status})`, res.status);
    if (!res.ok && body.status !== "ok") throw new VidereApiError(body.error?.message || `HTTP ${res.status}`, res.status, body as AnyEnvelope);
    return body as T;
  }

  async function postJson<T>(path: string, body: unknown, timeout = timeoutMs): Promise<{ res: Response; body: T | unknown }> {
    const res = await f(`${base}${path}`, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(timeout),
    });
    return { res, body: await readBody(res) };
  }

  async function postQuery(path: string, params: Record<string, string | number | boolean | undefined>, timeout = timeoutMs): Promise<{ res: Response; body: unknown }> {
    const res = await f(`${base}${path}${qs(params)}`, {
      method: "POST",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(timeout),
    });
    return { res, body: await readBody(res) };
  }

  function throwIfErrorEnvelope(res: Response, body: unknown): asserts body is AnyEnvelope | JobStatus {
    if (isJobStatus(body)) {
      if (body.state === "error") {
        const env = isEnvelope(body.envelope) ? (body.envelope as AnyEnvelope) : undefined;
        throw new VidereApiError(body.error || env?.error?.message || `job error (${res.status})`, body.http ?? res.status, env, body);
      }
      return;
    }
    if (isEnvelope(body)) {
      if (!res.ok && body.status !== "ok") throw new VidereApiError(body.error?.message || `HTTP ${res.status}`, res.status, body as AnyEnvelope);
      return;
    }
    throw new VidereApiError(`unexpected response (${res.status})`, res.status);
  }

  async function start(path: string, params: Record<string, string | number | boolean | undefined>): Promise<JobStatus | AnyEnvelope> {
    const { res, body } = await postQuery(path, params, timeoutMs);
    throwIfErrorEnvelope(res, body);
    return body as JobStatus | AnyEnvelope;
  }

  async function job(id: string): Promise<JobStatus> {
    if (!JOB_ID_RE.test(id)) throw new VidereApiError("invalid job id", 400);
    const res = await f(`${base}/api/v1/job/${id}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(jobTimeoutMs) });
    const body: unknown = await readBody(res);
    if (!isJobStatus(body)) {
      if (isEnvelope(body) && !res.ok) throw new VidereApiError(body.error?.message || `HTTP ${res.status}`, res.status, body as AnyEnvelope);
      throw new VidereApiError(`unexpected job response (${res.status})`, res.status);
    }
    if (body.state === "error") {
      const env = isEnvelope(body.envelope) ? (body.envelope as AnyEnvelope) : undefined;
      throw new VidereApiError(body.error || env?.error?.message || `job error (${res.status})`, body.http ?? res.status, env, body);
    }
    return body;
  }

  async function waitForDone(started: JobStatus | AnyEnvelope, fetchFinal: () => Promise<AnyEnvelope | Envelope>): Promise<AnyEnvelope | Envelope> {
    if (isEnvelope(started) && !isJobStatus(started)) return started as AnyEnvelope;
    let current = started as JobStatus;
    if (current.state === "done" || current.final) return fetchFinal();
    if (current.state === "none") throw new VidereApiError("job not found", 404, undefined, current);
    for (;;) {
      await new Promise((r) => setTimeout(r, pollMs));
      current = await job(current.job);
      if (current.state === "done" || current.final) return fetchFinal();
      if (current.state === "none") throw new VidereApiError("job not found", 404, undefined, current);
    }
  }

  return {
    /** Token check (one-shot): GET /api/v1/token */
    token: (address: string, chain: Chain = "auto") => getEnvelope<Envelope>("/api/v1/token", { address, chain }),
    /** Wallet check (one-shot): GET /api/v1/wallet */
    wallet: (address: string, chain: Chain = "auto") => getEnvelope<AnyEnvelope>("/api/v1/wallet", { address, chain }),
    /** URL / domain check (one-shot): GET /api/v1/url */
    url: (target: string) => getEnvelope<AnyEnvelope>("/api/v1/url", { target }),
    /** Cluster map: GET /api/v1/cluster */
    cluster: (address: string, chain: Chain, depth?: number, max_nodes?: number) =>
      getEnvelope<AnyEnvelope>("/api/v1/cluster", { address, chain, depth, max_nodes }),
    /** Same-ticker lookup: GET /api/v1/ticker */
    ticker: (symbol: string) => getEnvelope<AnyEnvelope>("/api/v1/ticker", { symbol }),
    /**
     * Re-read a finished check without starting a new run: GET ...&saved=1.
     * The job payload itself has no envelope; use this after state=done.
     */
    savedToken: (address: string, chain: Chain = "auto") => getEnvelope<Envelope>("/api/v1/token", { address, chain, saved: 1 }),
    savedWallet: (address: string, chain: Chain = "auto") => getEnvelope<AnyEnvelope>("/api/v1/wallet", { address, chain, saved: 1 }),
    savedUrl: (target: string) => getEnvelope<AnyEnvelope>("/api/v1/url", { target, saved: 1 }),

    /** Start a token check: POST /api/v1/token/start. Returns a job handle (or an error envelope). */
    startToken: (address: string, chain: Chain = "auto") => start("/api/v1/token/start", { address, chain }),
    /** Start a wallet check: POST /api/v1/wallet/start */
    startWallet: (address: string, chain: Chain = "auto") => start("/api/v1/wallet/start", { address, chain }),
    /** Start a URL check: POST /api/v1/url/start */
    startUrl: (target: string) => start("/api/v1/url/start", { target }),

    /** Poll a running check: GET /api/v1/job/{id}. Never starts a run. Job ids are 24 lowercase hex chars. */
    job,

    /** Start a token check and poll until done, then GET the report with saved=1. */
    startAndPollToken: async (address: string, chain: Chain = "auto") =>
      waitForDone(await start("/api/v1/token/start", { address, chain }), () =>
        getEnvelope<Envelope>("/api/v1/token", { address, chain, saved: 1 }),
      ),
    startAndPollWallet: async (address: string, chain: Chain = "auto") =>
      waitForDone(await start("/api/v1/wallet/start", { address, chain }), () =>
        getEnvelope<AnyEnvelope>("/api/v1/wallet", { address, chain, saved: 1 }),
      ),
    startAndPollUrl: async (target: string) =>
      waitForDone(await start("/api/v1/url/start", { target }), () =>
        getEnvelope<AnyEnvelope>("/api/v1/url", { target, saved: 1 }),
      ),

    /**
     * Transaction simulation: POST /api/v1/simulate/run.
     * Not a start/job endpoint. Pass a body produced by `validateSimForm`.
     */
    simulate: async (chain: string, body: SimBody) => {
      const { res, body: raw } = await postJson(`/api/v1/simulate/run${qs({ chain })}`, body, timeoutMs);
      if (!isEnvelope(raw)) throw new VidereApiError(`unexpected response (${res.status})`, res.status);
      if (!res.ok && raw.status !== "ok") throw new VidereApiError(raw.error?.message || `HTTP ${res.status}`, res.status, raw as AnyEnvelope);
      return raw as AnyEnvelope;
    },
    /**
     * Offline signature decode: POST /api/v1/simulate/decode-signature.
     * Nothing is signed or broadcast. Body is typically { payload, chain, check_addresses }.
     */
    decodeSignature: async (body: { payload: string; chain?: string; check_addresses?: boolean }) => {
      const { res, body: raw } = await postJson("/api/v1/simulate/decode-signature", body, timeoutMs);
      if (!isEnvelope(raw) && !(raw && typeof raw === "object")) {
        throw new VidereApiError(`unexpected response (${res.status})`, res.status);
      }
      if (isEnvelope(raw) && !res.ok && raw.status !== "ok") {
        throw new VidereApiError(raw.error?.message || `HTTP ${res.status}`, res.status, raw as AnyEnvelope);
      }
      if (!res.ok) throw new VidereApiError(`HTTP ${res.status}`, res.status, isEnvelope(raw) ? (raw as AnyEnvelope) : undefined);
      return raw as AnyEnvelope | Record<string, unknown>;
    },
  };
}
export type VidereClient = ReturnType<typeof createClient>;
