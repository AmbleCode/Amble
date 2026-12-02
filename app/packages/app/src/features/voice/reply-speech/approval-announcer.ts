/** A pending approval, reduced to what a spoken line needs. */
export interface PendingApprovalLine {
  id: string;
  name: string;
  title?: string;
  description?: string;
}

export interface ApprovalAnnouncerPort {
  /** Speaks one line, replacing any other speech. */
  speak(id: string, text: string): void;
  /** Stops speech only when `id` is the one being spoken. */
  stopIfSpeaking(id: string): void;
}

const MAX_ACTION_CHARS = 120;

export function approvalSpeechText(botName: string, request: PendingApprovalLine): string {
  const raw = (request.title || request.description || request.name || "")
    .replace(/\s+/g, " ")
    .trim();
  const action =
    raw.length > MAX_ACTION_CHARS ? `${raw.slice(0, MAX_ACTION_CHARS).trimEnd()}…` : raw;
  const who = botName.trim() || "Your bot";
  return action ? `${who} needs approval to ${action}.` : `${who} needs your approval.`;
}

/**
 * Speaks each new pending approval once and stops the line when it is resolved. It never answers a
 * request: approval stays with the person in the conversation.
 */
export function createApprovalAnnouncer(port: ApprovalAnnouncerPort) {
  const announced = new Set<string>();
  return {
    observe(botName: string, pending: readonly PendingApprovalLine[]) {
      const live = new Set(pending.map((request) => request.id));
      for (const id of announced) {
        if (!live.has(id)) {
          announced.delete(id);
          port.stopIfSpeaking(approvalId(id));
        }
      }
      for (const request of pending) {
        if (announced.has(request.id)) continue;
        announced.add(request.id);
        port.speak(approvalId(request.id), approvalSpeechText(botName, request));
      }
    },
    /** Marks current requests as already known, so opening a conversation is silent. */
    prime(pending: readonly PendingApprovalLine[]) {
      for (const request of pending) announced.add(request.id);
    },
  };
}

function approvalId(id: string) {
  return `approval:${id}`;
}
