import type { ClientErrorHandoffResult } from "./handoff";
import { buildClientErrorAgentPrompt } from "./report";
import { captureClientError, getLatestClientErrorEntry } from "./store";

export { buildClientErrorAgentPrompt, captureClientError, getLatestClientErrorEntry };
export type { ClientErrorEntry } from "./types";
export type { ClientErrorPromptContext } from "./report";

/**
 * Narrow entry for the crash fallback: imports stay light until the user acts, and the
 * host runtime, workspace stores and clipboard are loaded only on demand.
 */
export async function sendClientErrorReport(report: string): Promise<ClientErrorHandoffResult> {
  const [{ redactClientErrorReport }, { sendClientErrorToAgent }] = await Promise.all([
    import("./redact"),
    import("./handoff"),
  ]);
  return sendClientErrorToAgent({ report: redactClientErrorReport(report) });
}

export async function copyClientErrorText(text: string): Promise<void> {
  const Clipboard = await import("expo-clipboard");
  await Clipboard.setStringAsync(text);
}
