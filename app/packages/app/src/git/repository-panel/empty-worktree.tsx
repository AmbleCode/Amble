import { useCallback, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { parseGitHubRemoteUrl } from "@getpaseo/protocol/git-remote";
import { Button } from "@/components/ui/button";
import { useToast } from "@/contexts/toast-context";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import {
  openDesktopTarget,
  useDesktopOpenTargets,
  type DesktopOpenTarget,
} from "@/workspace/desktop-open-targets";
import { openExternalUrl } from "@/utils/open-external-url";
import { openExplorerSidebarView } from "@/workspace-tabs/explorer-sidebar";
import { useIsCompactFormFactor } from "@/constants/layout";
import { getForgePresentation } from "@/git/forge";
import type { WorkspaceDescriptor } from "@/stores/session-store";

function SuggestionRow({
  title,
  detail,
  first = false,
  children,
}: {
  title: string;
  detail?: string;
  first?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={[styles.row, !first && styles.rowBorder]}>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        {detail ? (
          <Text style={styles.hint} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function OpenDesktopRow({
  target,
  workspacePath,
}: {
  target: DesktopOpenTarget;
  workspacePath: string;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const open = useCallback(() => {
    void openDesktopTarget({ editorId: target.id, workspacePath }).catch((error: unknown) => {
      toast.error(
        error instanceof Error ? error.message : t("workspace.git.openInEditor.failedOpen"),
      );
    });
  }, [target.id, workspacePath, toast, t]);
  return (
    <SuggestionRow
      title={t("workspaceChrome.panels.repository.openRepositoryIn", {
        target: target.label,
        defaultValue: "Open the repository in {{target}}",
      })}
    >
      <Button variant="outline" size="sm" onPress={open}>
        {t("workspaceChrome.panels.repository.openIn", {
          target: target.label,
          defaultValue: "Open in {{target}}",
        })}
      </Button>
    </SuggestionRow>
  );
}

export function RepositoryEmptyWorktree({
  serverId,
  workspace,
  clean,
  branch,
  remoteUrl,
  onHistory,
  onPullRequest,
}: {
  serverId: string;
  workspace: WorkspaceDescriptor;
  clean: boolean;
  branch?: string | null;
  remoteUrl?: string | null;
  onHistory: () => void;
  onPullRequest: () => void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const branchName = branch ?? workspace.name;
  const branchLabel =
    branch === null ? t("workspaceChrome.panels.repository.detachedHead") : branchName;
  const prContext = getForgePresentation(workspace.forge ?? "github").changeRequestContext;
  const isLocal = useIsLocalDaemon(serverId);
  const { targets } = useDesktopOpenTargets({ isLocalExecution: isLocal });
  const editor = targets.find((target) => target.kind === "editor");
  const manager = targets.find((target) => target.kind === "file-manager");
  const repository = remoteUrl ? parseGitHubRemoteUrl(remoteUrl) : null;
  const webUrl = repository
    ? `https://github.com/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}`
    : null;
  const openWeb = useCallback(() => {
    if (webUrl) void openExternalUrl(webUrl);
  }, [webUrl]);
  const openFiles = useCallback(
    () =>
      openExplorerSidebarView({
        isCompact: compact,
        workspaceKey: `${serverId}:${workspace.id}`,
        view: "files",
      }),
    [compact, serverId, workspace],
  );
  return (
    <View
      style={styles.empty}
      testID={clean ? "repository-no-local-changes" : "repository-select-file"}
    >
      <View style={styles.content}>
        <Text style={styles.title}>
          {t(
            clean
              ? "workspaceChrome.panels.repository.noLocalChanges"
              : "workspaceChrome.panels.repository.selectChangedFile",
            {
              defaultValue: clean ? "No local changes" : "Select a changed file",
            },
          )}
        </Text>
        <Text style={styles.hint}>
          {t(
            clean
              ? "workspaceChrome.panels.repository.cleanWorktreeHint"
              : "workspaceChrome.panels.repository.reviewFilesHint",
            {
              defaultValue: clean
                ? "There are no uncommitted changes in this worktree. Choose what to do next."
                : "Select a file on the left to review its working and staged changes.",
            },
          )}
        </Text>
        <View style={styles.card}>
          <SuggestionRow
            first
            title={t("workspaceChrome.panels.repository.reviewBranch", {
              defaultValue: "Review this branch",
            })}
            detail={branchLabel}
          >
            <Button size="sm" onPress={remoteUrl ? onPullRequest : onHistory}>
              {remoteUrl
                ? t("workspaceChrome.panels.repository.pullRequest", { context: prContext })
                : t("workspaceChrome.panels.repository.history")}
            </Button>
          </SuggestionRow>
          {editor ? (
            <OpenDesktopRow target={editor} workspacePath={workspace.workspaceDirectory} />
          ) : null}
          {manager ? (
            <OpenDesktopRow target={manager} workspacePath={workspace.workspaceDirectory} />
          ) : (
            <SuggestionRow
              title={t("workspaceChrome.panels.repository.viewRepositoryFiles", {
                defaultValue: "View the files in your repository",
              })}
            >
              <Button variant="outline" size="sm" onPress={openFiles}>
                {t("panels.file.label", { defaultValue: "Files" })}
              </Button>
            </SuggestionRow>
          )}
          {webUrl ? (
            <SuggestionRow
              title={t("workspaceChrome.panels.repository.openRepositoryOnGitHub", {
                defaultValue: "Open the repository page on GitHub",
              })}
            >
              <Button variant="outline" size="sm" onPress={openWeb}>
                {t("workspaceChrome.panels.repository.viewOnGitHub", {
                  defaultValue: "View on GitHub",
                })}
              </Button>
            </SuggestionRow>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  empty: {
    flex: 1,
    minWidth: 0,
    padding: theme.spacing[6],
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface0,
  },
  content: { width: "100%", maxWidth: 560, gap: theme.spacing[2] },
  title: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  hint: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  card: {
    marginTop: theme.spacing[2],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
  },
  rowBorder: { borderTopWidth: theme.borderWidth[1], borderTopColor: theme.colors.border },
  rowText: { flex: 1, minWidth: 160, gap: theme.spacing[0.5] },
  rowTitle: { fontSize: theme.fontSize.base, color: theme.colors.foreground, flexShrink: 1 },
}));
