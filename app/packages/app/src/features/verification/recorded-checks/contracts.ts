import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { Buffer } from "buffer";
import {
  parseLocalWebUrl,
  resolveLocalWebService,
  localWebUrlForHost,
} from "@/features/app-development/app-preview/links/url/index";
import { selectedTestPath } from "@/features/verification/project-tests";

export const RECORDING_MAX_BYTES = 128 * 1024;
export function recordingPaths(id: string) {
  if (!/^[a-f0-9]{32}$/.test(id)) throw new Error("RECORDED_CHECKS_ID_INVALID");
  const directory = `.amble/recorded-checks/${id}`;
  return { source: `${directory}/recording.spec.ts`, status: `${directory}/status.json` };
}
export function recordingTarget(input: {
  local: boolean;
  active: boolean;
  connected: boolean;
  writable: boolean;
  privatePreview: boolean;
  url: string;
  scripts: readonly WorkspaceScriptPayload[];
}): { url: string; reason: null } | { url: null; reason: string } {
  if (!input.local)
    return { url: null, reason: "Recording requires Amble desktop on this computer." };
  if (!input.connected || !input.active)
    return { url: null, reason: "Return to the connected app preview to record." };
  if (!input.writable)
    return { url: null, reason: "Full Access to this workspace is required." };
  if (input.privatePreview)
    return { url: null, reason: "Private previews cannot transfer their sign-in to the recorder." };
  const url = parseLocalWebUrl(input.url);
  const service = url ? resolveLocalWebService(url, input.scripts) : null;
  if (
    !url ||
    url.username ||
    url.password ||
    !service ||
    service.lifecycle !== "running" ||
    service.backendMode === "per-client"
  )
    return { url: null, reason: "Choose a running local web app registered to this workspace." };
  return { url: localWebUrlForHost(url), reason: null };
}
export function checkSource(value: string): boolean {
  return (
    value.trim().length > 0 &&
    Buffer.byteLength(value, "utf8") <= RECORDING_MAX_BYTES &&
    !value.includes("\0")
  );
}
export function checkDestination(value: string): string | null {
  return selectedTestPath(value);
}
export interface RecordingStatus {
  version: 1;
  id: string;
  phase: "recording" | "finished" | "failed";
  exitCode: number | null;
}
export function parseRecordingStatus(value: string, id: string): RecordingStatus | null {
  if (value.length > 2048) return null;
  try {
    const v = JSON.parse(value);
    if (
      v.version !== 1 ||
      v.id !== id ||
      !["recording", "finished", "failed"].includes(v.phase) ||
      (v.exitCode !== null && !Number.isSafeInteger(v.exitCode)) ||
      (v.phase === "finished" && v.exitCode !== 0)
    )
      return null;
    return { version: 1, id, phase: v.phase, exitCode: v.exitCode };
  } catch {
    return null;
  }
}
