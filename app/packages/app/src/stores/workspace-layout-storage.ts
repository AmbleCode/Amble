// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { chatHistoryTabTargetStorageSchema } from "@/features/conversations/chat-history-source/target";
import { z } from "zod";
import type { SplitNode, WorkspaceLayout } from "./workspace-layout-actions";

// COMPAT(providerOptionControls): added in v0.15.0, remove after 2027-05-01. Layouts saved before
// the rename stored the same record as `featureValues`.
function renameLegacyFeatureValues(value: unknown): unknown {
  if (typeof value !== "object" || value === null || !("featureValues" in value)) return value;
  const { featureValues, ...rest } = value as { featureValues: unknown } & Record<string, unknown>;
  return "providerOptions" in rest ? rest : { ...rest, providerOptions: featureValues };
}

const WorkspaceDraftTabSetupStorageSchema = z.preprocess(
  renameLegacyFeatureValues,
  z.strictObject({
    provider: z.string(),
    cwd: z.string(),
    modeId: z.string().nullable(),
    model: z.string().nullable(),
    thinkingOptionId: z.string().nullable(),
    providerOptions: z.record(z.string(), z.json()),
    systemPrompt: z.string().nullable().optional(),
  }),
);
const WorkspaceTabTargetStorageSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("new_tab") }),
  z.strictObject({
    kind: z.literal("draft"),
    draftId: z.string(),
    setup: WorkspaceDraftTabSetupStorageSchema.optional(),
  }),
  z.strictObject({ kind: z.literal("agent"), agentId: z.string() }),
  z.strictObject({
    kind: z.literal("provider_subagent"),
    parentAgentId: z.string(),
    subagentId: z.string(),
  }),
  chatHistoryTabTargetStorageSchema,
  z.strictObject({ kind: z.literal("terminal"), terminalId: z.string() }),
  z.strictObject({
    kind: z.literal("script_execution"),
    executionId: z.string().min(1),
    scriptName: z.string().min(1),
  }),
  z.strictObject({ kind: z.literal("browser"), browserId: z.string() }),
  z.strictObject({
    kind: z.literal("native_preview"),
    previewId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/u),
  }),
  z.strictObject({
    kind: z.literal("remote_desktop"),
    instanceId: z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,64}$/u)
      .optional(),
  }),
  z.strictObject({ kind: z.literal("changes_tree") }),
  z.strictObject({ kind: z.literal("files") }),
  z.strictObject({
    kind: z.literal("vscodium"),
    initialFile: z
      .strictObject({
        path: z.string(),
        lineStart: z.number().int().positive().optional(),
        lineEnd: z.number().int().positive().optional(),
        columnStart: z.number().int().positive().optional(),
      })
      .optional(),
  }),
  z.strictObject({ kind: z.literal("pull_request") }),
  z.strictObject({ kind: z.literal("publish") }),
  z.strictObject({ kind: z.literal("repository") }),
  z.strictObject({ kind: z.literal("workspace_attention") }),
  z.strictObject({
    kind: z.literal("file"),
    path: z.string(),
    artifact: z
      .discriminatedUnion("authority", [
        z.strictObject({
          authority: z.literal("workspace"),
          workspaceRoot: z.string().min(1),
          fileName: z.string().min(1),
          mimeType: z.string().min(1),
        }),
        z.strictObject({
          authority: z.literal("upload"),
          fileName: z.string().min(1),
          mimeType: z.string().min(1),
        }),
        z.strictObject({
          authority: z.literal("screenshot"),
          agentId: z.string().min(1),
          artifactId: z.string().min(1),
          fileName: z.string().min(1),
          mimeType: z.string().min(1),
        }),
      ])
      .optional(),
    lineStart: z.number().int().positive().optional(),
    lineEnd: z.number().int().positive().optional(),
  }),
  z.strictObject({
    kind: z.literal("working_diff"),
    focusPath: z.string().optional(),
    focusRequestId: z.number().optional(),
    // COMPAT(workingDiffTarget): accepted from pre-canonical tab ids; normalization removes them.
    mode: z.enum(["uncommitted", "base"]).optional(),
    baseRef: z.string().nullable().optional(),
    ignoreWhitespace: z.boolean().optional(),
  }),
  z.strictObject({ kind: z.literal("setup"), workspaceId: z.string() }),
  z.strictObject({ kind: z.literal("commit_diff"), sha: z.string() }),
  z.discriminatedUnion("context", [
    z.strictObject({
      kind: z.literal("plugin"),
      pluginId: z.string(),
      panelId: z.string(),
      context: z.literal("workspace"),
      params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
      identityKey: z.string().optional(),
    }),
    z.strictObject({
      kind: z.literal("plugin"),
      pluginId: z.string(),
      panelId: z.string(),
      context: z.literal("agent"),
      agentId: z.string(),
      params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
      identityKey: z.string().optional(),
    }),
  ]),
]);
export const WorkspaceTabStorageSchema = z.strictObject({
  tabId: z.string(),
  target: WorkspaceTabTargetStorageSchema,
  createdAt: z.number(),
  state: z.json().optional(),
});
// COMPAT(gitHistoryTab): the built-in Git history tab was removed in 0.2.10. Layouts that saved
// one must still load, without it. Remove after 2027-07-01.
function withoutGitHistoryTabs(pane: unknown): unknown {
  if (!pane || typeof pane !== "object") return pane;
  const { tabs, tabIds, focusedTabId } = pane as {
    tabs?: unknown;
    tabIds?: unknown;
    focusedTabId?: unknown;
  };
  if (!Array.isArray(tabs)) return pane;
  const retired = new Set(
    tabs.filter((tab) => tab?.target?.kind === "git_history").map((tab) => tab.tabId),
  );
  if (retired.size === 0) return pane;
  return {
    ...pane,
    tabs: tabs.filter((tab) => !retired.has(tab?.tabId)),
    tabIds: Array.isArray(tabIds) ? tabIds.filter((id) => !retired.has(id)) : tabIds,
    focusedTabId: retired.has(focusedTabId) ? null : focusedTabId,
  };
}
const SplitNodeStorageSchema: z.ZodType<SplitNode> = z.lazy(() =>
  z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("pane"),
      pane: z.preprocess(
        withoutGitHistoryTabs,
        z.strictObject({
          id: z.string(),
          tabIds: z.array(z.string()),
          focusedTabId: z.string().nullable(),
          tabs: z.array(WorkspaceTabStorageSchema).optional(),
          hidden: z.boolean().optional(),
        }),
      ),
    }),
    z.strictObject({
      kind: z.literal("group"),
      group: z.strictObject({
        id: z.string(),
        direction: z.enum(["horizontal", "vertical"]),
        children: z.array(SplitNodeStorageSchema),
        sizes: z.array(z.number()),
      }),
    }),
  ]),
);
const WorkspaceLayoutStorageSchema: z.ZodType<WorkspaceLayout> = z.strictObject({
  root: SplitNodeStorageSchema,
  focusedPaneId: z.string().nullable(),
  parentTabIdByTabId: z.record(z.string(), z.string()).optional(),
});
export const WorkspaceLayoutPersistedStateSchema = z.strictObject({
  pinnedAgentIdsByWorkspace: z.record(z.string(), z.array(z.string())).optional(),
  movedAgentIdsByWorkspace: z.record(z.string(), z.array(z.string())).optional(),
  layoutByWorkspace: z.record(z.string(), WorkspaceLayoutStorageSchema),
  splitSizesByWorkspace: z.record(z.string(), z.record(z.string(), z.array(z.number()))).optional(),
  explorerSidebarWidthByWorkspace: z.record(z.string(), z.number()).optional(),
  // COMPAT(explorerSidebarWidth): added in v0.6, remove after 2027-08-25.
  explorerSidebarRatioByWorkspace: z.record(z.string(), z.number()).optional(),
  // COMPAT(explorerSidebarNaming): accepted from builds that called this dock the Side panel.
  sidePanelRatioByWorkspace: z.record(z.string(), z.number()).optional(),
  // The persisted keys keep their pre-rename spelling: the schema is strict, so a
  // rename here would fail every existing blob and wipe the layout it describes.
  explorerPaneIdByWorkspace: z.record(z.string(), z.string().nullable()).optional(),
  explorerSidebarPaneIdByWorkspace: z.record(z.string(), z.string().nullable()).optional(),
  sidePaneIdByWorkspace: z.record(z.string(), z.string().nullable()).optional(),
  pullRequestTabAutoOpenedByWorkspace: z.record(z.string(), z.literal(true)).optional(),
  // COMPAT(pullRequestAutoAdd): PR detection stopped opening a tab in v0.5; accepted
  // and ignored so upgrading does not discard the layout. Remove after 2027-08-20.
  acknowledgedPullRequestByWorkspace: z.record(z.string(), z.string()).optional(),
});
