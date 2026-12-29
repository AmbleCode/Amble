export interface ReplyFailureNotice {
  serverId: string;
  agentId: string;
  reason: "offline" | "refused";
  detail?: string;
}

/** Web and desktop show no local phone reply-failure notification. */
export async function notifyReplyFailure(_failure: ReplyFailureNotice): Promise<void> {}
