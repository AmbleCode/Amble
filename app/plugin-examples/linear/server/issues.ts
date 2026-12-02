// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PluginAttachmentSearchPayload, RpcInput } from "@getpaseo/plugin";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { searchIssuesRpc } from "../shared/issues";
import { createLinearIssueSearch } from "./linear";

/** Reuse the Linear account saved in Amble Settings > Integrations when present. */
export function linearApiKey(server: PluginServerContext): string {
  const connected = server.integrations?.read("linear");
  if (connected?.status === "connected") return connected.credential;
  return process.env.LINEAR_API_KEY ?? "";
}

export async function searchIssues(
  { query }: RpcInput<typeof searchIssuesRpc>,
  server: PluginServerContext,
): Promise<PluginAttachmentSearchPayload> {
  const linear = createLinearIssueSearch({ apiKey: linearApiKey(server) });
  return linear.search(query);
}
