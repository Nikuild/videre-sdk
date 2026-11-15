/** Public shapes for POST /api/v1/{token,wallet,url}/start and GET /api/v1/job/{id}. */

export type JobState = "running" | "done" | "error" | "none";

/** Preliminary snapshot while a check is still running. Never a verdict, never a clearance. */
export type JobPrelimKind = "checking" | "checking_risk";

export interface JobPrelimFlag {
  severity: "critical" | "high";
  flag: string;
  source?: string;
}

export interface JobPrelimPayload {
  status: string;
  as_of?: string | null;
  source?: string | null;
}

export interface JobPrelim {
  kind: JobPrelimKind;
  final: false;
  sections: Record<string, string>;
  payloads?: Record<string, JobPrelimPayload>;
  flags: JobPrelimFlag[];
  t?: number | null;
}

export interface JobStatus {
  job: string;
  state: JobState;
  poll?: string;
  final?: boolean;
  what?: string;
  http?: number;
  envelope?: unknown;
  prelim?: JobPrelim;
  error?: string;
}

export function isJobStatus(x: unknown): x is JobStatus {
  if (!x || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  return typeof o.job === "string" && typeof o.state === "string";
}

/** Derive a display kind from a prelim payload. Critical flags => checking_risk; never a green state. */
export function prelimKind(flags: JobPrelimFlag[] | undefined): JobPrelimKind {
  return (flags || []).some((f) => f.severity === "critical") ? "checking_risk" : "checking";
}
