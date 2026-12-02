export const PLUGIN_TEMPLATES = ["greeting", "panel", "lifecycle", "acp-provider"] as const;
export type PluginTemplate = (typeof PLUGIN_TEMPLATES)[number];

export function templateFiles(template: PluginTemplate): Map<string, string> {
  if (template === "panel")
    return new Map([
      [
        "index.client.tsx",
        `import type { PluginClientContext } from "@getpaseo/plugin/client";
import { Overview } from "./client/overview";
export default function contribute(client: PluginClientContext) {
  client.addWorkspacePanel({ id: "overview", title: "Workspace overview", icon: "PanelsTopLeft", context: "workspace", locations: ["workspace", "explorer"], Component: Overview });
  client.addCommandCenterItem({ id: "overview", title: "Open workspace overview", icon: "PanelsTopLeft", context: "workspace", onSelect({ openPanel }) { openPanel("overview"); } });
  return () => {};
}
`,
      ],
      [
        "client/overview.tsx",
        `import { useWorkspace, type PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import { Text, View } from "react-native";
export function Overview({ workspaceId, theme, layout }: PluginWorkspacePanelProps) {
  const name = useWorkspace(workspaceId, (workspace) => workspace.name);
  return <View style={{ flex: 1, padding: layout.compact ? 16 : 24, backgroundColor: theme.colors.surface0 }}><Text style={{ color: theme.colors.foreground }}>{name ?? "Workspace"}</Text></View>;
}
`,
      ],
    ]);
  if (template === "lifecycle")
    return new Map([
      [
        "index.server.ts",
        `import type { PluginServerContext } from "@getpaseo/plugin/server";
import { describeOutcome } from "./server/outcome";
export default function contribute(server: PluginServerContext) {
  const unsubscribe = server.on("agent.turn_ended", ({ outcome }) => { console.log(describeOutcome(outcome.kind)); });
  return () => unsubscribe();
}
`,
      ],
      [
        "server/outcome.ts",
        `export function describeOutcome(kind: "completed" | "failed" | "canceled"): string {
  return "Agent turn " + kind;
}
`,
      ],
      [
        "server/outcome.test.mjs",
        `import { test } from "node:test";
import { strict as assert } from "node:assert";
import { describeOutcome } from "./outcome.ts";
test("describes completed and failed turns", () => {
  assert.equal(describeOutcome("completed"), "Agent turn completed");
  assert.equal(describeOutcome("failed"), "Agent turn failed");
});
`,
      ],
    ]);
  if (template === "acp-provider")
    return new Map([
      [
        "index.server.ts",
        `import type { PluginServerContext } from "@getpaseo/plugin/server";
import { runAcpProvider } from "@getpaseo/plugin/server/acp";
export default function contribute(server: PluginServerContext) {
  // Replace this placeholder with a trusted, installed ACP executable and its arguments.
  server.registerProvider(runAcpProvider({ id: "my-acp-agent", label: "My ACP agent", command: ["REPLACE_WITH_ACP_EXECUTABLE"] }));
  return () => {};
}
`,
      ],
    ]);
  return new Map();
}
