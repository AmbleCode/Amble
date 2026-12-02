import { useCallback, useMemo, type ReactNode } from "react";
import { Text, View } from "react-native";
import type { GitToolsSnapshot, GitToolsRefDetails } from "@getpaseo/protocol/git-tools";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import type { GitOperationKind } from "./operation-model";
import type { OpenOperation } from "./management";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
import { GitRefFacts } from "./refs-facts";
import { legacyGitCommitRef, legacyGitNameAllowed } from "./refs-actions";
function branchDeleteReason(branch: GitToolsSnapshot["branches"][number]) {
  if (branch.current) return "The current branch cannot be deleted.";
  if (branch.checkedOutElsewhere) return "This branch is checked out in another worktree.";
  return undefined;
}
export function OperationMenuItem({
  kind,
  seedKey,
  seedValue,
  open,
  children,
  disabled,
  explanation,
}: {
  kind: GitOperationKind;
  seedKey?: string;
  seedValue?: string;
  open: OpenOperation;
  children: ReactNode;
  disabled?: boolean;
  explanation?: string;
}) {
  const seed = useMemo(
    () => (seedKey && seedValue ? { [seedKey]: seedValue } : undefined),
    [seedKey, seedValue],
  );
  const press = useCallback(() => open(kind, seed), [open, kind, seed]);
  return (
    <DropdownMenuItem
      onSelect={press}
      disabled={disabled}
      description={explanation}
      testID={`git-tools-operation-${kind}`}
    >
      {children}
    </DropdownMenuItem>
  );
}
export function BranchRow({
  branch,
  enabled,
  open,
  compare,
  rewrite,
  metadata,
  tracking,
}: {
  branch: GitToolsSnapshot["branches"][number];
  enabled: boolean;
  open: OpenOperation;
  compare?: (branch: string) => void;
  rewrite?: () => void;
  metadata?: GitToolsRefDetails;
  tracking?: () => void;
}) {
  const copy = useGitToolsCopy();
  const reference = metadata ? legacyGitCommitRef(metadata) : branch.name;
  const commitReason = reference ? undefined : "This reference does not identify a commit.";
  const commitExplanation = commitReason ? copy(commitReason) : undefined;
  const compareBranch = useCallback(() => {
    if (reference) compare?.(reference);
  }, [compare, reference]);
  return (
    <View style={styles.row} testID={metadata ? `git-ref-${metadata.ref}` : undefined}>
      <View style={styles.rowBody}>
        <Text style={styles.name} numberOfLines={1}>
          {branch.name}
        </Text>
        <Text style={styles.muted}>
          {branch.current ? `${copy("Current")} · ` : ""}
          {branch.oid.slice(0, 7)}
        </Text>
        {metadata ? <GitRefFacts row={metadata} /> : null}
      </View>
      <DropdownMenu>
        <DropdownMenuTrigger
          accessibilityRole="button"
          style={styles.touchMenuControl}
          accessibilityLabel={copy("Actions for branch {{name}}", { name: branch.name })}
          testID={`git-tools-branch-actions-${branch.name}`}
        >
          <Text style={styles.text}>{copy("More")}</Text>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {tracking ? (
            <DropdownMenuItem onSelect={tracking} disabled={!enabled}>
              {copy("Configure upstream…")}
            </DropdownMenuItem>
          ) : null}
          {branch.current && rewrite ? (
            <DropdownMenuItem onSelect={rewrite} disabled={!enabled}>
              {copy("Rewrite commits onto…")}
            </DropdownMenuItem>
          ) : null}
          {compare ? (
            <DropdownMenuItem
              onSelect={compareBranch}
              disabled={!reference}
              description={commitExplanation}
            >
              {copy("Compare with current branch…")}
            </DropdownMenuItem>
          ) : null}
          <OperationMenuItem
            kind="merge"
            seedKey="ref"
            seedValue={reference ?? undefined}
            open={open}
            disabled={!enabled || !reference}
            explanation={commitExplanation}
          >
            {copy("Merge into current branch…")}
          </OperationMenuItem>
          <OperationMenuItem
            kind="rebase"
            seedKey="ref"
            seedValue={reference ?? undefined}
            open={open}
            disabled={!enabled || !reference}
            explanation={commitExplanation}
          >
            {copy("Rebase current branch onto this…")}
          </OperationMenuItem>
          <OperationMenuItem
            kind="branchCreate"
            seedKey="startPoint"
            seedValue={reference ?? undefined}
            open={open}
            disabled={!enabled || !reference}
            explanation={commitExplanation}
          >
            {copy("Create branch from here…")}
          </OperationMenuItem>
          {!branch.remote ? (
            <BranchNameActions branch={branch} enabled={enabled} open={open} />
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
}

function BranchNameActions({
  branch,
  enabled,
  open,
}: {
  branch: GitToolsSnapshot["branches"][number];
  enabled: boolean;
  open: OpenOperation;
}) {
  const copy = useGitToolsCopy();
  const nameReason = legacyGitNameAllowed(branch.name)
    ? undefined
    : "Name-based actions are unavailable for this reference name.";
  const deleteReason = branchDeleteReason(branch) ?? nameReason;
  return (
    <>
      <OperationMenuItem
        kind="branchRename"
        seedKey="name"
        seedValue={branch.name}
        open={open}
        disabled={!enabled || !!nameReason}
        explanation={nameReason ? copy(nameReason) : undefined}
      >
        {copy("Rename\u2026")}
      </OperationMenuItem>
      <OperationMenuItem
        kind="branchDelete"
        seedKey="name"
        seedValue={branch.name}
        open={open}
        disabled={!enabled || !!deleteReason}
        explanation={deleteReason ? copy(deleteReason) : undefined}
      >
        {copy("Delete\u2026")}
      </OperationMenuItem>
    </>
  );
}
