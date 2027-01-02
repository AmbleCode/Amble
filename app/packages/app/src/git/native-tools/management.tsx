import { CheckoutCommitItem } from "./checkout-commit-item";
import { GitRefsView } from "./refs-view";
import { GitReflogView } from "./reflog-view";
import { legacyGitCurrentRef } from "./refs-actions";
import type { GitToolsGuard } from "./model";
import { BranchRow, OperationMenuItem } from "./branch-row";
import { useGitToolsCopy } from "./use-copy";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import type { GitToolsOperation, GitToolsSnapshot } from "@getpaseo/protocol/git-tools";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { GitOperationKind } from "./operation-model";
import type { GitConfirmation } from "./operation-sheet";
import { gitToolsStyles as styles } from "./styles";
import { useSessionStore } from "@/stores/session-store";
import { GitComparison } from "./compare-view";
import { RetainedPanel } from "@/components/retained-panel";
import { GitSubmodules } from "./submodules-view";
import { GitRepositorySettings } from "./settings-view";
import { GitTagPublication } from "./tag-publication";
import { GitRemoteProtection } from "./remote-protection";
import { GitProjectPolicy } from "./project-policy";
import { GitRemoteBranchDeletion } from "./remote-branch-deletion";
import type { GitToolsModel, GitToolsState } from "./model";

function TagPublicationEntry({
  readScope,
  model,
  state,
  enabled,
  available,
}: {
  readScope?: { serverId: string; workspaceId: string };
  model?: GitToolsModel;
  state?: GitToolsState;
  enabled: boolean;
  available: boolean;
}) {
  if (!readScope || !model || !state) return null;
  return (
    <GitTagPublication
      key={`${readScope.serverId}:${readScope.workspaceId}`}
      {...readScope}
      model={model}
      state={state}
      enabled={enabled}
      available={available}
    />
  );
}

function RemoteProtectionEntry(
  props: Parameters<typeof TagPublicationEntry>[0] & { tag?: boolean },
) {
  const { readScope, model, state, enabled, available, tag } = props;
  if (!readScope || !model || !state) return null;
  return (
    <GitRemoteProtection
      tag={tag}
      key={`${readScope.serverId}:${readScope.workspaceId}:${tag ? "tag" : "branch"}`}
      {...readScope}
      model={model}
      state={state}
      enabled={enabled}
      available={available}
    />
  );
}
function ProjectPolicyEntry(props: Parameters<typeof TagPublicationEntry>[0]) {
  const { readScope, model, state, enabled, available } = props;
  if (!readScope || !model || !state) return null;
  return (
    <GitProjectPolicy
      key={`${readScope.serverId}:${readScope.workspaceId}`}
      {...readScope}
      model={model}
      state={state}
      enabled={enabled}
      available={available}
    />
  );
}
function RemoteBranchDeletionEntry(
  props: Parameters<typeof TagPublicationEntry>[0] & { cleanup?: boolean; tag?: boolean },
) {
  const { readScope, model, state, enabled, available, cleanup, tag } = props;
  if (!readScope || !model || !state) return null;
  let family = "branch";
  if (tag) family = "tag";
  else if (cleanup) family = "cleanup";
  return (
    <GitRemoteBranchDeletion
      cleanup={cleanup}
      tag={tag}
      key={`${readScope.serverId}:${readScope.workspaceId}:${family}`}
      {...readScope}
      model={model}
      state={state}
      enabled={enabled}
      available={available}
    />
  );
}
function TagRemoteEntries(
  props: Omit<Parameters<typeof TagPublicationEntry>[0], "available"> & {
    features?: {
      gitToolsTagPublication?: boolean;
      gitToolsRemoteTagProtection?: boolean;
      gitToolsRemoteTagDeletion?: boolean;
    };
  },
) {
  const { features, ...entry } = props;
  return (
    <>
      <TagPublicationEntry {...entry} available={features?.gitToolsTagPublication === true} />
      <RemoteProtectionEntry
        {...entry}
        tag
        available={features?.gitToolsRemoteTagProtection === true}
      />
      <RemoteBranchDeletionEntry
        {...entry}
        tag
        available={features?.gitToolsRemoteTagDeletion === true}
      />
    </>
  );
}
export type OpenOperation = (kind: GitOperationKind, seed?: Record<string, string>) => void;
type Confirm = (confirmation: GitConfirmation) => void;
export function GitCommitActions({
  commitRef: ref,
  enabled,
  open,
  serverId,
  cwd,
  onCheckedOut,
}: {
  commitRef: string;
  enabled: boolean;
  open: OpenOperation;
  serverId: string;
  cwd: string;
  onCheckedOut?: () => void;
}) {
  const copy = useGitToolsCopy();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        style={styles.touchMenuControl}
        accessibilityLabel={copy("Commit actions")}
        testID="git-tools-commit-actions"
      >
        <Text style={styles.text}>{copy("Commit actions")}</Text>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <OperationMenuItem
          kind="cherryPick"
          seedKey="ref"
          seedValue={ref}
          open={open}
          disabled={!enabled}
        >
          {copy("Cherry-pick…")}
        </OperationMenuItem>
        <OperationMenuItem
          kind="revert"
          seedKey="ref"
          seedValue={ref}
          open={open}
          disabled={!enabled}
        >
          {copy("Revert…")}
        </OperationMenuItem>
        <OperationMenuItem
          kind="reset"
          seedKey="ref"
          seedValue={ref}
          open={open}
          disabled={!enabled}
        >
          {copy("Reset current branch to here…")}
        </OperationMenuItem>
        <OperationMenuItem
          kind="branchCreate"
          seedKey="startPoint"
          seedValue={ref}
          open={open}
          disabled={!enabled}
        >
          {copy("Create branch here…")}
        </OperationMenuItem>
        <OperationMenuItem
          kind="tagCreate"
          seedKey="ref"
          seedValue={ref}
          open={open}
          disabled={!enabled}
        >
          {copy("Create tag here…")}
        </OperationMenuItem>
        <CheckoutCommitItem
          serverId={serverId}
          cwd={cwd}
          commit={ref}
          disabled={!enabled}
          onCheckedOut={onCheckedOut}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
export function GitBranches({
  snapshot,
  enabled,
  open,
  readScope,
  execute,
  rewrite,
  notice,
}: {
  snapshot: GitToolsSnapshot;
  enabled: boolean;
  open: OpenOperation;
  readScope?: { serverId: string; workspaceId: string };
  execute?: (operation: GitToolsOperation, guard?: GitToolsGuard) => Promise<boolean>;
  rewrite?: () => void;
  notice?: string | null;
}) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const networkEnabled = enabled && snapshot.canManageNetwork === true;
  const [remoteOpen, setRemoteOpen] = useState(false);
  const [compareHead, setCompareHead] = useState<string | null>(null);
  const compareSupported = useSessionStore(
    (store) =>
      !!readScope &&
      store.sessions[readScope.serverId]?.serverInfo?.features?.gitToolsCompare === true,
  );
  const closeCompare = useCallback(() => setCompareHead(null), []);
  const remoteExpansion = useMemo(() => ({ expanded: remoteOpen }), [remoteOpen]);
  const newBranch = useCallback(
    () =>
      open(
        "branchCreate",
        snapshot.head ? { startPoint: legacyGitCurrentRef(snapshot.branch, snapshot.head) } : {},
      ),
    [open, snapshot.branch, snapshot.head],
  );
  const fetch = useCallback(() => open("fetch"), [open]);
  const toggleRemote = useCallback(() => setRemoteOpen((value) => !value), []);
  const refsSupported = useSessionStore((store) =>
    readScope
      ? store.sessions[readScope.serverId]?.serverInfo?.features?.gitToolsRefsDetails === true
      : false,
  );
  const local = snapshot.branches
    .filter((branch) => !branch.remote)
    .sort((left, right) => Number(right.current) - Number(left.current));
  const remote = snapshot.branches.filter((branch) => branch.remote);
  const comparison =
    compareHead && readScope && compareSupported ? (
      <GitComparison
        serverId={readScope.serverId}
        workspaceId={readScope.workspaceId}
        base={legacyGitCurrentRef(snapshot.branch, snapshot.head)}
        head={compareHead}
        onBack={closeCompare}
      />
    ) : null;
  return (
    <View style={styles.root} testID="git-tools-view-branches">
      {comparison}
      <RetainedPanel active={!comparison}>
        <View style={styles.header}>
          <Button
            size={size}
            onPress={newBranch}
            disabled={!enabled}
            testID="git-tools-operation-branchCreate"
          >
            {copy("New branch")}
          </Button>
          <Button
            size={size}
            variant="outline"
            onPress={fetch}
            disabled={!networkEnabled}
            testID="git-tools-operation-fetch"
          >
            {copy("Fetch")}
          </Button>
        </View>
        {snapshot.canManageNetwork !== true ? (
          <Text style={[styles.muted, styles.stack]} testID="git-tools-network-owner-required">
            {copy(
              "Only people with Full Access can manage remotes or fetch with native Git tools.",
            )}
          </Text>
        ) : null}
        {refsSupported && readScope ? (
          <GitRefsView
            mode="branches"
            serverId={readScope.serverId}
            workspaceId={readScope.workspaceId}
            snapshot={snapshot}
            enabled={enabled}
            open={open}
            execute={execute}
            notice={notice}
            compare={compareSupported ? setCompareHead : undefined}
            rewrite={rewrite}
          />
        ) : (
          <ScrollView>
            <Text style={[styles.name, styles.stack]}>{copy("Local")}</Text>
            {local.map((branch) => (
              <BranchRow
                key={branch.name}
                branch={branch}
                enabled={enabled}
                open={open}
                compare={compareSupported ? setCompareHead : undefined}
                rewrite={rewrite}
              />
            ))}
            {!local.length ? (
              <Text style={[styles.muted, styles.stack]}>{copy("No local branches.")}</Text>
            ) : null}
            <Button
              size={size}
              variant="ghost"
              onPress={toggleRemote}
              accessibilityState={remoteExpansion}
            >
              {copy("Remote branches ({{count}})", { count: remote.length })}
              {remoteOpen ? "▾" : "▸"}
            </Button>
            {remoteOpen
              ? remote.map((branch) => (
                  <BranchRow
                    key={branch.name}
                    branch={branch}
                    enabled={enabled}
                    open={open}
                    compare={compareSupported ? setCompareHead : undefined}
                  />
                ))
              : null}
          </ScrollView>
        )}
      </RetainedPanel>
    </View>
  );
}

function StashRow({
  stash,
  snapshot,
  enabled,
  execute,
  confirm,
  details,
}: {
  stash: GitToolsSnapshot["stashes"][number];
  snapshot: GitToolsSnapshot;
  enabled: boolean;
  execute: (operation: GitToolsOperation) => Promise<boolean>;
  confirm: Confirm;
  details?: (oid: string) => void;
}) {
  const copy = useGitToolsCopy();
  const review = useCallback(() => details?.(stash.oid), [details, stash.oid]);
  const apply = useCallback(() => {
    void execute({ kind: "stashApply", index: stash.index, oid: stash.oid });
  }, [execute, stash]);
  const pop = useCallback(
    () =>
      confirm({
        operation: { kind: "stashPop", index: stash.index, oid: stash.oid, confirm: true },
        snapshot,
        title: copy("Pop stash"),
        message: copy(
          "Apply stash@{ {{index}} } and remove its entry after successful application. Conflicts may need your input.",
          { index: stash.index },
        ),
      }),
    [confirm, stash, snapshot, copy],
  );
  const drop = useCallback(
    () =>
      confirm({
        operation: { kind: "stashDrop", index: stash.index, oid: stash.oid, confirm: true },
        snapshot,
        title: copy("Drop stash"),
        message: copy(
          "Remove stash@{ {{index}} } ({{subject}}). Saved edits may be permanently lost.",
          { index: stash.index, subject: stash.subject },
        ),
      }),
    [confirm, stash, snapshot, copy],
  );
  return (
    <View style={styles.row}>
      <View style={styles.rowBody}>
        <Text style={styles.name}>{stash.subject}</Text>
        <Text style={styles.muted}>
          {copy("stash@")}
          {`{${stash.index}}`}
          {copy("·")}
          {stash.oid.slice(0, 7)}
        </Text>
      </View>
      <Button
        variant="ghost"
        size="sm"
        onPress={apply}
        disabled={!enabled}
        testID={`git-tools-stash-apply-${stash.index}`}
      >
        {copy("Apply")}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          accessibilityRole="button"
          style={styles.touchMenuControl}
          accessibilityLabel={copy("Actions for stash {{index}}", { index: stash.index })}
        >
          <Text style={styles.text}>{copy("More")}</Text>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {details ? (
            <DropdownMenuItem onSelect={review}>{copy("Review stash")}</DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onSelect={pop} disabled={!enabled}>
            {copy("Pop…")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={drop} disabled={!enabled}>
            {copy("Drop…")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
}
export function GitStashes({
  snapshot,
  enabled,
  open,
  execute,
  confirm,
  details,
  recover,
}: {
  snapshot: GitToolsSnapshot;
  enabled: boolean;
  open: OpenOperation;
  execute: (operation: GitToolsOperation) => Promise<boolean>;
  confirm: Confirm;
  details?: (oid: string) => void;
  recover?: () => void;
}) {
  const copy = useGitToolsCopy();
  const create = useCallback(() => open("stashCreate"), [open]);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  return (
    <View style={styles.root} testID="git-tools-view-stashes">
      <View style={styles.header}>
        <Button
          size={size}
          onPress={create}
          disabled={!enabled}
          testID="git-tools-operation-stashCreate"
        >
          {copy("Stash changes")}
        </Button>
        {recover ? (
          <Button size={size} variant="outline" onPress={recover} testID="git-stash-find-lost">
            {copy("Find lost stashes")}
          </Button>
        ) : null}
      </View>
      <ScrollView>
        {snapshot.stashes.map((stash) => (
          <StashRow
            key={`${stash.index}:${stash.oid}`}
            stash={stash}
            snapshot={snapshot}
            enabled={enabled}
            execute={execute}
            confirm={confirm}
            details={details}
          />
        ))}
        {!snapshot.stashes.length ? (
          <Text style={[styles.muted, styles.stack]}>
            {copy("No stashes. Stash saves uncommitted work so you can switch tasks.")}
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

function MoreGroup({
  id,
  label,
  count,
  children,
  available = true,
}: {
  id: "tags" | "recovery" | "remotes" | "submodules" | "settings" | "project-policy";
  label: string;
  count?: number;
  children: ReactNode;
  available?: boolean;
}) {
  const copy = useGitToolsCopy();
  const [open, setOpen] = useState(false);
  const expansion = useMemo(() => ({ expanded: open }), [open]);
  const [mounted, setMounted] = useState(false);
  const toggle = useCallback(() => {
    setMounted(true);
    setOpen((value) => !value);
  }, []);
  return (
    <View
      style={available ? undefined : styles.hidden}
      accessibilityElementsHidden={!available}
      importantForAccessibility={available ? "auto" : "no-hide-descendants"}
    >
      <View style={styles.header}>
        <Button
          variant="ghost"
          size="sm"
          onPress={toggle}
          accessibilityState={expansion}
          testID={`git-tools-more-${id}`}
        >
          {`${label}${count === undefined ? "" : ` ${copy("(")}${count}${copy(")")}`} ${open ? "▾" : "▸"}`}
        </Button>
      </View>
      {mounted ? <RetainedPanel active={open && available}>{children}</RetainedPanel> : null}
    </View>
  );
}
function TagRow({
  tag,
  enabled,
  open,
}: {
  tag: GitToolsSnapshot["tags"][number];
  enabled: boolean;
  open: OpenOperation;
}) {
  const copy = useGitToolsCopy();
  const remove = useCallback(() => open("tagDelete", { name: tag.name }), [open, tag.name]);
  return (
    <View style={styles.row}>
      <View style={styles.rowBody}>
        <Text style={styles.name}>{tag.name}</Text>
        <Text style={styles.mono}>{tag.oid.slice(0, 7)}</Text>
      </View>
      <Button variant="ghost" size="sm" onPress={remove} disabled={!enabled}>
        {copy("Delete…")}
      </Button>
    </View>
  );
}
function RecoveryRow({
  item,
  enabled,
  open,
}: {
  item: GitToolsSnapshot["reflog"][number];
  enabled: boolean;
  open: OpenOperation;
}) {
  const copy = useGitToolsCopy();
  const recover = useCallback(() => open("reflogRestore", { oid: item.oid }), [open, item.oid]);
  return (
    <View style={styles.row}>
      <View style={styles.rowBody}>
        <Text style={styles.name}>{item.subject}</Text>
        <Text style={styles.mono}>
          {item.selector}
          {copy("·")}
          {item.oid.slice(0, 7)}
        </Text>
      </View>
      <Button
        variant="ghost"
        size="sm"
        onPress={recover}
        disabled={!enabled}
        testID={`git-tools-recover-${item.selector}`}
      >
        {copy("Create branch here…")}
      </Button>
    </View>
  );
}
function RemoteRow({
  remote,
  enabled,
  open,
}: {
  remote: GitToolsSnapshot["remotes"][number];
  enabled: boolean;
  open: OpenOperation;
}) {
  const copy = useGitToolsCopy();
  const fetch = useCallback(() => open("fetch", { remote: remote.name }), [open, remote.name]);
  const edit = useCallback(
    () => open("remoteSet", { name: remote.name, url: remote.fetchUrl }),
    [open, remote.name, remote.fetchUrl],
  );
  const remove = useCallback(
    () => open("remoteRemove", { name: remote.name }),
    [open, remote.name],
  );
  return (
    <View style={styles.row}>
      <View style={styles.rowBody}>
        <Text style={styles.name}>{remote.name}</Text>
        <Text style={styles.muted} numberOfLines={1} ellipsizeMode="middle">
          {`${copy("Fetch:")} ${remote.fetchUrl}`}
        </Text>
        <Text style={styles.muted} numberOfLines={1} ellipsizeMode="middle">
          {`${copy("Push:")} ${remote.pushUrl}`}
        </Text>
      </View>
      <DropdownMenu>
        <DropdownMenuTrigger
          style={styles.touchMenuControl}
          accessibilityLabel={copy("Actions for remote {{name}}", { name: remote.name })}
        >
          <Text style={styles.text}>{copy("More")}</Text>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={fetch} disabled={!enabled}>
            {copy("Fetch…")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={edit} disabled={!enabled}>
            {copy("Edit URL…")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={remove} disabled={!enabled}>
            {copy("Remove…")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
}
export function GitMore({
  snapshot,
  enabled,
  open,
  readScope,
  model,
  state,
}: {
  snapshot: GitToolsSnapshot;
  enabled: boolean;
  open: OpenOperation;
  readScope?: { serverId: string; workspaceId: string };
  model?: GitToolsModel;
  state?: GitToolsState;
}) {
  const copy = useGitToolsCopy();
  const features = useSessionStore((store) =>
    readScope ? store.sessions[readScope.serverId]?.serverInfo?.features : undefined,
  );
  const refsSupported = features?.gitToolsRefsDetails === true;
  const reflogSupported = features?.gitToolsReflogDetails === true;
  const networkEnabled = enabled && snapshot.canManageNetwork === true;
  const tag = useCallback(() => open("tagCreate"), [open]);
  const remote = useCallback(() => open("remoteAdd"), [open]);
  return (
    <ScrollView style={styles.root} testID="git-tools-view-more">
      <MoreGroup
        id="tags"
        label={copy("Tags")}
        count={refsSupported ? undefined : snapshot.tags.length}
      >
        <View style={styles.stack}>
          <Button
            variant="outline"
            size="sm"
            onPress={tag}
            disabled={!enabled}
            testID="git-tools-operation-tagCreate"
          >
            {copy("New tag")}
          </Button>
          {features?.gitToolsTagPublication !== true ? (
            <Text style={styles.muted}>
              {copy(
                "Tags are local to this computer's repository; pushing tags is not available here.",
              )}
            </Text>
          ) : null}
        </View>
        <TagRemoteEntries
          features={features}
          readScope={readScope}
          model={model}
          state={state}
          enabled={networkEnabled}
        />
        {refsSupported && readScope ? (
          <GitRefsView
            mode="tags"
            serverId={readScope.serverId}
            workspaceId={readScope.workspaceId}
            snapshot={snapshot}
            enabled={enabled}
            open={open}
          />
        ) : (
          <>
            {snapshot.tags.map((item) => (
              <TagRow key={item.name} tag={item} enabled={enabled} open={open} />
            ))}
            {!snapshot.tags.length ? (
              <Text style={[styles.muted, styles.stack]}>{copy("No tags.")}</Text>
            ) : null}
          </>
        )}
      </MoreGroup>
      <MoreGroup
        id="recovery"
        label={copy("Recovery")}
        count={reflogSupported ? undefined : snapshot.reflog.length}
      >
        {reflogSupported && readScope ? (
          <GitReflogView
            serverId={readScope.serverId}
            workspaceId={readScope.workspaceId}
            enabled={enabled}
            open={open}
          />
        ) : (
          <>
            <Text style={[styles.muted, styles.stack]}>
              {copy(
                "Find a commit you lost and put a branch on it. This does not change your current branch or files. The host returns up to 100 local reflog entries.",
              )}
            </Text>
            {snapshot.reflog.map((item) => (
              <RecoveryRow key={item.selector} item={item} enabled={enabled} open={open} />
            ))}
            {!snapshot.reflog.length ? (
              <Text style={[styles.muted, styles.stack]}>{copy("No reflog entries.")}</Text>
            ) : null}
          </>
        )}
      </MoreGroup>
      <MoreGroup id="remotes" label={copy("Remotes")} count={snapshot.remotes.length}>
        {snapshot.canManageNetwork !== true ? (
          <Text style={[styles.muted, styles.stack]}>
            {copy(
              "Only people with Full Access can manage remotes or fetch with native Git tools.",
            )}
          </Text>
        ) : null}
        <View style={styles.stack}>
          <Button
            variant="outline"
            size="sm"
            onPress={remote}
            disabled={!networkEnabled}
            testID="git-tools-operation-remoteAdd"
          >
            {copy("Add remote")}
          </Button>
        </View>
        {snapshot.remotes.map((item) => (
          <RemoteRow key={item.name} remote={item} enabled={networkEnabled} open={open} />
        ))}
        {!snapshot.remotes.length ? (
          <Text style={[styles.muted, styles.stack]}>{copy("No remotes configured.")}</Text>
        ) : null}
        <RemoteProtectionEntry
          readScope={readScope}
          model={model}
          state={state}
          enabled={networkEnabled}
          available={features?.gitToolsRemoteProtection === true}
        />
        <RemoteBranchDeletionEntry
          readScope={readScope}
          model={model}
          state={state}
          enabled={networkEnabled}
          available={features?.gitToolsRemoteBranchDeletion === true}
        />
        <RemoteBranchDeletionEntry
          cleanup
          readScope={readScope}
          model={model}
          state={state}
          enabled={networkEnabled}
          available={features?.gitToolsRemoteBranchCleanup === true}
        />
      </MoreGroup>
      <SubmodulesGroup readScope={readScope} model={model} state={state} enabled={enabled} />
      <SettingsGroup readScope={readScope} model={model} state={state} enabled={enabled} />
      <ProjectPolicyGroup
        readScope={readScope}
        model={model}
        state={state}
        enabled={networkEnabled}
      />
    </ScrollView>
  );
}

function ProjectPolicyGroup(props: Omit<Parameters<typeof ProjectPolicyEntry>[0], "available">) {
  const copy = useGitToolsCopy();
  const available = useSessionStore(
    (store) =>
      props.readScope &&
      store.sessions[props.readScope.serverId]?.serverInfo?.features?.gitToolsProjectGitPolicy ===
        true,
  );
  return (
    <MoreGroup
      id="project-policy"
      label={copy("Local branch protection")}
      available={available === true}
    >
      <ProjectPolicyEntry {...props} available={available === true} />
    </MoreGroup>
  );
}

function SettingsGroup({
  readScope,
  model,
  state,
  enabled,
}: {
  readScope?: { serverId: string; workspaceId: string };
  model?: GitToolsModel;
  state?: GitToolsState;
  enabled: boolean;
}) {
  const copy = useGitToolsCopy();
  const features = useSessionStore((store) =>
    readScope ? store.sessions[readScope.serverId]?.serverInfo?.features : undefined,
  );
  if (!readScope || !model || !state) return null;
  return (
    <MoreGroup
      id="settings"
      label={copy("Repository settings")}
      available={features?.gitTools === true && features.gitToolsRepositorySettings === true}
    >
      <GitRepositorySettings
        serverId={readScope.serverId}
        workspaceId={readScope.workspaceId}
        model={model}
        state={state}
        enabled={enabled}
      />
    </MoreGroup>
  );
}

function SubmodulesGroup({
  readScope,
  model,
  state,
  enabled,
}: {
  readScope?: { serverId: string; workspaceId: string };
  model?: GitToolsModel;
  state?: GitToolsState;
  enabled: boolean;
}) {
  const copy = useGitToolsCopy();
  const supported = useSessionStore(
    (store) =>
      readScope &&
      store.sessions[readScope.serverId]?.serverInfo?.features?.gitToolsSubmodulesDetails === true,
  );
  if (!supported || !readScope || !model || !state) return null;
  return (
    <MoreGroup id="submodules" label={copy("Submodules")}>
      <GitSubmodules
        serverId={readScope.serverId}
        workspaceId={readScope.workspaceId}
        model={model}
        state={state}
        enabled={enabled}
      />
    </MoreGroup>
  );
}
