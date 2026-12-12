export type ParityStatus = "covered" | "partial" | "not-covered" | "accepted";
export type ParityBasis = "new-side" | "shared-owner" | "layout-independent";

export interface ParityRow {
  id: string;
  title: string;
  status: ParityStatus;
  basis: ParityBasis | "";
  tests: string[];
  mounts?: { file: string; has: string }[];
  missing: string;
  caveat?: string;
  decision?: { date: string; text: string };
}

export interface ParityPrecondition {
  id: string;
  title: string;
  met: boolean;
  evidence: string[];
  missing: string;
}

export interface ParityOutOfGate {
  id: string;
  title: string;
  reason: string;
  unmounted: { folder: string; scan?: string[] };
}

export interface ParityManifest {
  roots: Record<string, string>;
  preconditions: ParityPrecondition[];
  rows: ParityRow[];
  outOfGate?: ParityOutOfGate[];
}

export interface ParitySummary {
  total: number;
  counts: Record<ParityStatus, number>;
  basis: Record<ParityBasis, number>;
  blockingRows: string[];
  openPreconditions: string[];
  reached: boolean;
}

export const STATUSES: ParityStatus[];
export const BASES: ParityBasis[];
export function expectedRowIds(): string[];
export function loadManifest(path: string): ParityManifest;
export function resolveSpec(
  manifest: ParityManifest,
  repoRoot: string,
  spec: string,
): string | null;
export function validate(manifest: ParityManifest, repoRoot: string): string[];
export function summarize(manifest: ParityManifest): ParitySummary;
export function renderReport(manifest: ParityManifest, errors: string[], date: string): string;
