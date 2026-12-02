import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";

export async function inspectPreviewPlan(
  client: Pick<DaemonClient, "readProjectPreviewPlan">,
  repoRoot: string,
  port: number,
) {
  const result = await client.readProjectPreviewPlan({ repoRoot, port });
  if (!result.ok) throw new Error(`Unable to inspect project: ${result.error.code}`);
  if (!result.previewPlan)
    throw new Error(
      "PREVIEW_CONFIG_READ: The host did not return a preview plan. Retry inspection.",
    );
  return result.previewPlan;
}
