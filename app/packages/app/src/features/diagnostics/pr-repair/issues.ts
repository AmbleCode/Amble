import { ForgeSearchItemSchema } from "@getpaseo/protocol/messages";
import type { AgentIntakeForgeSearchClient } from "@/features/agent-session/agent-intake";
import { feedbackUrl, redactFeedback, type Feedback } from "./model";

/** Existing forge search owns credentials and project authorization. No direct HTTP. */
export async function loadTriageIssues(
  client: AgentIntakeForgeSearchClient,
  cwd: string,
  prUrl: string,
): Promise<{ status: "ready"; items: Feedback[] } | { status: "denied" | "failedLoad" }> {
  try {
    const payload = await client.searchForge({
      cwd,
      query: "is:open",
      kinds: ["issue"],
      limit: 10,
    });
    if (payload.authState !== "authenticated") return { status: "denied" };
    if (payload.error) return { status: "failedLoad" };
    const pr = new URL(prUrl);
    const projectPath = pr.pathname.split("/pull/")[0];
    const items = payload.items.flatMap((value): Feedback[] => {
      const parsed = ForgeSearchItemSchema.safeParse(value);
      if (!parsed.success || parsed.data.kind !== "issue") return [];
      const item = parsed.data,
        url = feedbackUrl(item.url);
      if (!url) return [];
      const source = new URL(url);
      // Never mix repository search hits into another repository's task.
      if (source.origin !== pr.origin || source.pathname.split("/issues/")[0] !== projectPath)
        return [];
      return [
        {
          id: `issue:${item.number}`,
          kind: "comment",
          label: redactFeedback(`#${item.number} ${item.title}`, 240),
          body: redactFeedback(item.body ?? ""),
          url,
        },
      ];
    });
    return {
      status: "ready",
      items: [...new Map(items.map((item) => [item.id, item])).values()].slice(0, 10),
    };
  } catch {
    return { status: "failedLoad" };
  }
}
