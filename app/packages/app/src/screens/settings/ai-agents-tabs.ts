/**
 * The destinations of the consolidated AI & agents host area. Every tab
 * composes an existing owner; nothing here owns provider, model, route or usage
 * state. Legacy host-section slugs stay routable and select the same tab so old
 * deep links keep working.
 */
export type AiAgentsTab =
  | "connections"
  | "agentSoftware"
  | "orchestration"
  | "skills"
  | "routing"
  | "usage";

/** Host sections that compose the AI & agents page, mapped to their tab. */
const HOST_SECTION_TABS: Record<string, AiAgentsTab> = {
  ai: "agentSoftware",
  // Model connections: API keys and sign-in accounts. `connections` is the host Overview.
  "model-connections": "connections",
  agents: "agentSoftware",
  // Providers and Usage were separate rows; their pages are this page's tabs.
  providers: "agentSoftware",
  usage: "usage",
  orchestration: "orchestration",
  // Skills was a separate row; its page is this page's tab. The MCP tools and Amble Tools
  // slugs (`mcp`, `amble-tools`) open the Tools & prompts row instead.
  skills: "skills",
  // The Routing tab keeps its original slug so saved links still open it.
  omniroute: "routing",
};

export function aiAgentsTabForHostSection(section: string): AiAgentsTab | null {
  return HOST_SECTION_TABS[section] ?? null;
}
