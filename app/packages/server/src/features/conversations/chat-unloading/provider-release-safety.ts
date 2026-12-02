/**
 * ADR-0085 provider safety for a session that can already prove it may stop its runtime but has
 * no provider-specific release check.
 *
 * The idle-runtime lane only releases a chat when the provider positively answers "safe"
 * (`finishedChatCanUnload` in `features/conversations/chat-unloading/policy.ts`). Providers without that answer
 * are retained forever, which is why a host running OpenCode never released finished chats while
 * Claude and Codex did. `canStopRuntime` is the provider's own refusal of a closed session, a live
 * turn, running tools, pending permissions and queued input; it also probes the provider's own
 * session state. Reusing it gives a positive answer without inventing a second safety check.
 *
 * A release keeps the provider session id, so the chat resumes on its next prompt. When the
 * session cannot prove a resumable continuation, or the probe fails, the answer is `unknown` and
 * the chat stays loaded.
 */

export type ProviderReleaseSafety = "safe" | "busy" | "unknown";

export interface ProviderReleaseSafetyInput {
  /** The session runtime is already closed. */
  closed: boolean;
  /** The provider persists a session that a later prompt can resume. */
  resumable: boolean;
  canStopRuntime(): Promise<boolean>;
}

export async function providerReleaseSafety(
  input: ProviderReleaseSafetyInput,
): Promise<ProviderReleaseSafety> {
  if (input.closed || !input.resumable) return "unknown";
  try {
    return (await input.canStopRuntime()) ? "safe" : "busy";
  } catch {
    return "unknown";
  }
}
