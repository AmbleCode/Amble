import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import EllipsisVertical from "lucide-react-native/icons/ellipsis-vertical";
import UserRound from "lucide-react-native/icons/user-round";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { bySizing } from "@/components/ui/control-sizing";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { StatusBadge } from "@/components/ui/status-badge";
import { SettingsAddRow, SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { IdentityIconBadge } from "@/components/ui/identity-icon-badge";
import { pickNextBrowserProfileColor } from "@/desktop/browser/profiles";
import { ICON_SIZE } from "@/styles/theme";
import { settingsStyles } from "@/styles/settings";
import { WorkspaceLabelSwatchRow } from "@/workspace-labels/swatch";
import { confirmDialog } from "@/utils/confirm-dialog";
import type { BrowserIdentity, BrowserProfilesBridge, CookieImportReview } from "./contracts";
import type {
  BrowserProfileSwitchTarget,
  BrowserProfilesFormModel,
  BrowserProfilesFormState,
} from "./model";
import { useBrowserProfilesModel } from "./use-model";
import { useRetainedPanelActive } from "@/components/retained-panel";

export interface BrowserProfilesPanelProps {
  bridge?: BrowserProfilesBridge | null;
  scopeKey: string;
  initialProfileId?: string;
  switchTarget?: BrowserProfileSwitchTarget;
  heading?: boolean;
  defaultAction?: ReactNode;
  info?: string;
  /** False while a retained host (for example a closed sheet) hides this panel. */
  active?: boolean;
}

export function BrowserProfilesPanel(props: BrowserProfilesPanelProps) {
  if (!props.bridge)
    return (
      <Text style={settingsStyles.rowHint}>
        Browser profiles are available in the Amble desktop app. (BROWSER_PROFILE_UNAVAILABLE)
      </Text>
    );
  return <OpenBrowserProfilesPanel key={props.scopeKey} {...props} bridge={props.bridge} />;
}

function useRefreshWhenRevealed(
  model: { refresh(): unknown },
  presented: boolean,
  active: boolean | undefined = true,
) {
  const shown = presented && active;
  const wasShown = useRef(shown);
  useEffect(() => {
    // Active-tab counts are a snapshot: re-read them whenever the panel is revealed.
    if (shown && !wasShown.current) void model.refresh();
    wasShown.current = shown;
  }, [model, shown]);
}

function useCurrentSwitchTarget(
  switchTarget: BrowserProfilesPanelProps["switchTarget"],
  presented: boolean,
) {
  const visibility = useRef({ active: presented, generation: 0 });
  if (visibility.current.active !== presented)
    visibility.current = { active: presented, generation: visibility.current.generation + 1 };
  const generation = visibility.current.generation;
  // A hide invalidates an in-flight confirmation/resolve/registration even if
  // this retained form becomes visible again before that await finishes.
  const currentTarget = useMemo(
    () =>
      switchTarget
        ? {
            ...switchTarget,
            isCurrent: () =>
              visibility.current.active &&
              visibility.current.generation === generation &&
              switchTarget.isCurrent(),
          }
        : undefined,
    [switchTarget, generation],
  );
  return currentTarget;
}

/** What the open name field is for. Only one is open at a time. */
type Editor =
  | { kind: "create" }
  | { kind: "rename"; profileId: string }
  | { kind: "clone"; profileId: string };
type ModalEditor = { kind: "create" } | { kind: "rename"; profileId: string };
/** Where the latest progress, error or result is shown: beside what the person acted on. */
type Anchor = "row" | "create" | "list";

function prepareEditorDraft(model: BrowserProfilesFormModel, next: Editor): void {
  const current = model.getState();
  if (next.kind === "create") {
    model.selectProfile(current.selectedId);
    model.setName("");
    model.setColor(pickNextBrowserProfileColor(current.profiles));
    return;
  }
  const profile = current.profiles.find((item) => item.id === next.profileId);
  model.selectProfile(next.profileId);
  model.setName(next.kind === "rename" ? (profile?.name ?? "") : "");
  model.setColor(
    next.kind === "rename"
      ? (profile?.color ?? pickNextBrowserProfileColor(current.profiles))
      : null,
  );
}

function resolveProfileEditor(
  editor: Editor | null,
  profiles: BrowserIdentity[],
  formKey: number,
): { editor: ModalEditor | null; profile: BrowserIdentity | undefined; resetKey: string } {
  if (!editor || editor.kind === "clone") {
    return { editor: null, profile: undefined, resetKey: `closed:${formKey}` };
  }
  if (editor.kind === "rename") {
    return {
      editor,
      profile: profiles.find((item) => item.id === editor.profileId),
      resetKey: `rename:${editor.profileId}:${formKey}`,
    };
  }
  return { editor, profile: undefined, resetKey: `create:${formKey}` };
}

function closeEditorIfIdle(model: BrowserProfilesFormModel, close: () => void): void {
  if (!model.getState().busy) close();
}

async function submitEditorChanges(
  model: BrowserProfilesFormModel,
  editor: Editor,
  onSaved: () => void,
): Promise<void> {
  if (model.getState().busy || !model.getState().name.trim()) return;
  const beforeState = model.getState();
  if (editor.kind === "rename") {
    const profile = beforeState.profiles.find((item) => item.id === editor.profileId);
    if (
      profile &&
      beforeState.name.trim() === profile.name &&
      (beforeState.color ?? null) === (profile.color ?? null)
    ) {
      return;
    }
  }
  const before = beforeState.selectedId;
  if (editor.kind === "create") await model.create();
  else if (editor.kind === "rename") await model.rename();
  else await model.clone(confirmProfileClone);
  const after = model.getState();
  // A failure, or a declined clone, leaves the field open with its draft.
  if (after.error) return;
  if (editor.kind === "clone" && after.selectedId === before) return;
  onSaved();
}

const ThemedMore = withUnistyles(EllipsisVertical, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.md,
}));

function OpenBrowserProfilesPanel({
  bridge,
  initialProfileId = "default",
  switchTarget,
  heading = true,
  defaultAction,
  info,
  active,
}: BrowserProfilesPanelProps & { bridge: BrowserProfilesBridge }) {
  const { t } = useTranslation();
  const model = useBrowserProfilesModel(bridge, initialProfileId);
  const presented = useRetainedPanelActive();
  useRefreshWhenRevealed(model, presented, active);
  const currentTarget = useCurrentSwitchTarget(switchTarget, presented);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [editorFormKey, setEditorFormKey] = useState(0);
  const [anchor, setAnchor] = useState<Anchor>("row");

  const openEditor = useCallback(
    (next: Editor) => {
      prepareEditorDraft(model, next);
      setAnchor(next.kind === "create" ? "create" : "row");
      setEditorFormKey((value) => value + 1);
      setEditor(next);
    },
    [model],
  );
  const closeEditor = useCallback(() => {
    closeEditorIfIdle(model, () => {
      model.selectProfile(model.getState().selectedId);
      setEditor(null);
      setAnchor("row");
    });
  }, [model]);
  const submitEditor = useCallback(async () => {
    if (!editor) return;
    await submitEditorChanges(model, editor, () => {
      setEditor(null);
      setAnchor("row");
    });
  }, [editor, model]);
  // An open rename or copy field belongs to one profile, so acting on another closes it.
  // The new-profile draft is not tied to a profile and stays.
  const leaveRowEditor = useCallback(() => {
    setEditor((open) => (open?.kind === "create" ? open : null));
  }, []);
  const importFor = useCallback(
    (profileId: string) => {
      leaveRowEditor();
      setAnchor("row");
      model.selectProfile(profileId);
      void model.reviewImport();
    },
    [model, leaveRowEditor],
  );
  const removeProfile = useCallback(
    async (profileId: string) => {
      leaveRowEditor();
      setAnchor("row");
      model.selectProfile(profileId);
      await model.remove(confirmProfileRemoval);
      if (!model.getState().profiles.some((item) => item.id === profileId)) setAnchor("list");
    },
    [model, leaveRowEditor],
  );
  const clearProfileData = useCallback(
    async (profileId: string) => {
      leaveRowEditor();
      setAnchor("row");
      model.selectProfile(profileId);
      await model.clearData(confirmProfileDataClear);
    },
    [model, leaveRowEditor],
  );
  const useInTab = useCallback(
    (profileId: string) => {
      if (!currentTarget) return;
      leaveRowEditor();
      setAnchor("row");
      model.selectProfile(profileId);
      void model.switchProfile(currentTarget, confirmProfileSwitch);
    },
    [model, currentTarget, leaveRowEditor],
  );
  const refresh = useCallback(() => {
    void model.refresh();
  }, [model]);
  const create = useCallback(() => openEditor({ kind: "create" }), [openEditor]);

  const empty = state.profiles.length === 0;
  const hasRow = state.profiles.some((item) => item.id === state.selectedId);
  const feedback = <ProfileFeedback state={state} />;
  const modal = resolveProfileEditor(editor, state.profiles, editorFormKey);
  const modalOpen = modal.editor !== null;
  const rowFeedback = anchor === "row" && hasRow && !modalOpen;
  return (
    <View style={styles.panel}>
      <SettingsSection
        title={t("settings.general.browserData.profilesTitle")}
        heading={heading}
        info={info}
      >
        {empty ? (
          <Text style={settingsStyles.rowHint}>
            {state.loading ? "Loading browser profiles…" : "No browser profiles available"}
          </Text>
        ) : (
          <SettingsCard testID="settings-browser-profiles-card">
            {state.profiles.map((item) => (
              <ProfileRow
                key={item.id}
                model={model}
                state={state}
                profile={item}
                action={item.id === "default" ? defaultAction : undefined}
                editor={editor?.kind === "clone" ? editor : null}
                inTab={currentTarget ? item.id === currentTarget.currentProfileId : null}
                canUse={presented}
                onUse={useInTab}
                onEdit={openEditor}
                onImport={importFor}
                onRemove={removeProfile}
                onClearData={clearProfileData}
                onCheck={refresh}
                onCancelEditor={closeEditor}
                onSubmitEditor={submitEditor}
              >
                {rowFeedback && item.id === state.selectedId ? feedback : null}
              </ProfileRow>
            ))}
            {!editor && !state.review && !state.busy ? (
              <SettingsAddRow
                label={t("workspace.browser.profiles.newProfile")}
                onPress={create}
                testID="browser-profile-new"
              />
            ) : null}
          </SettingsCard>
        )}
        {!rowFeedback && !modalOpen ? feedback : null}
        {empty && !state.loading ? (
          <Button variant="outline" onPress={refresh} style={styles.start}>
            Try again
          </Button>
        ) : null}
      </SettingsSection>
      <BrowserProfileEditorModal
        editor={modal.editor}
        profile={modal.profile}
        state={state}
        model={model}
        resetKey={modal.resetKey}
        onClose={closeEditor}
        onSubmit={submitEditor}
      />
    </View>
  );
}

function BrowserProfileEditorModal({
  editor,
  profile,
  state,
  model,
  resetKey,
  onClose,
  onSubmit,
}: {
  editor: ModalEditor | null;
  profile?: BrowserIdentity;
  state: BrowserProfilesFormState;
  model: BrowserProfilesFormModel;
  resetKey: string;
  onClose(): void;
  onSubmit(): void;
}) {
  const { t } = useTranslation();
  const mode = editor?.kind;
  const trimmed = state.name.trim();
  const dirty =
    mode === "rename" && profile
      ? trimmed !== profile.name || (state.color ?? null) !== (profile.color ?? null)
      : trimmed.length > 0;
  const header = useMemo<SheetHeader>(
    () => ({
      title:
        mode === "rename"
          ? t("settings.general.browserData.editProfileTitle")
          : t("workspace.browser.profiles.newProfile"),
    }),
    [mode, t],
  );
  const footer = useMemo(
    () => (
      <View style={styles.modalFooter}>
        <Button
          variant="secondary"
          disabled={state.busy}
          onPress={onClose}
          testID="settings-browser-profile-modal-cancel"
        >
          {t("common.actions.cancel")}
        </Button>
        <Button
          variant="default"
          disabled={state.busy || !dirty}
          loading={state.busy}
          onPress={onSubmit}
          testID="settings-browser-profile-modal-submit"
        >
          {mode === "rename" ? t("common.actions.save") : t("workspace.browser.profiles.create")}
        </Button>
      </View>
    ),
    [dirty, mode, onClose, onSubmit, state.busy, t],
  );
  return (
    <AdaptiveModalSheet
      visible={editor !== null}
      onClose={onClose}
      header={header}
      footer={footer}
      testID="settings-browser-profile-modal"
    >
      <View style={styles.modalBody}>
        <Field
          label={t("settings.general.browserData.nameLabel")}
          error={state.error}
          testID="settings-browser-profile-name-field"
        >
          <FormTextInput
            initialValue={state.name}
            resetKey={resetKey}
            onChangeText={model.setName}
            onSubmitEditing={onSubmit}
            placeholder={t("workspace.browser.profiles.namePlaceholder")}
            editable={!state.busy}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={80}
            accessibilityLabel={t("settings.general.browserData.nameLabel")}
            testID="settings-browser-profile-name-input"
          />
        </Field>
        <Field
          label={t("settings.general.browserData.colorLabel")}
          testID="settings-browser-profile-color-field"
        >
          <WorkspaceLabelSwatchRow
            value={state.color}
            onChange={model.setColor}
            disabled={state.busy}
            testID="settings-browser-profile-color-swatches"
          />
        </Field>
      </View>
    </AdaptiveModalSheet>
  );
}

function ProfileFeedback({ state }: { state: BrowserProfilesFormState }) {
  if (state.busy)
    return (
      <Text accessibilityLiveRegion="polite" style={settingsStyles.rowHint}>
        Updating browser profiles…
      </Text>
    );
  if (state.error)
    return (
      <Text accessibilityRole="alert" style={settingsStyles.rowError}>
        {state.error}
      </Text>
    );
  if (state.status)
    return (
      <Text accessibilityLiveRegion="polite" style={settingsStyles.rowHint}>
        {state.status}
      </Text>
    );
  return null;
}

function tabCount(count: number) {
  return count === 1 ? "1 tab or window" : `${count} tabs or windows`;
}

function describeProfile(profile: BrowserIdentity) {
  return profile.activeTabs ? `Open in ${tabCount(profile.activeTabs)}` : undefined;
}

/** Why some actions are missing from an open profile, and what brings them back. */
function blockedHint(profile: BrowserIdentity) {
  const them = profile.activeTabs === 1 ? "it" : "them";
  return profile.id === "default"
    ? `Close ${them} to clone this profile or import cookies.`
    : `Close ${them} to clone this profile, import cookies, clear its data or delete it.`;
}

interface ProfileRowProps {
  model: BrowserProfilesFormModel;
  state: BrowserProfilesFormState;
  profile: BrowserIdentity;
  action?: ReactNode;
  editor: Extract<Editor, { profileId: string }> | null;
  /** Null outside a browser tab, where there is nothing to switch. */
  inTab: boolean | null;
  canUse: boolean;
  onUse(profileId: string): void;
  onEdit(editor: Editor): void;
  onImport(profileId: string): void;
  onRemove(profileId: string): void;
  onClearData(profileId: string): void;
  onCheck(): void;
  onCancelEditor(): void;
  onSubmitEditor(): void;
  children: ReactNode;
}

function ProfileRow({
  model,
  state,
  profile,
  action,
  editor,
  inTab,
  canUse,
  onUse,
  onEdit,
  onImport,
  onRemove,
  onClearData,
  onCheck,
  onCancelEditor,
  onSubmitEditor,
  children,
}: ProfileRowProps) {
  const use = useCallback(() => onUse(profile.id), [onUse, profile.id]);
  const editing = editor?.profileId === profile.id ? editor.kind : null;
  const reviewing = state.review?.profileId === profile.id ? state.review : null;
  const { t } = useTranslation();
  const meta =
    profile.id === "default"
      ? profile.activeTabs > 0
        ? t("settings.general.browserData.defaultWithTabsHint", { count: profile.activeTabs })
        : t("settings.general.browserData.defaultHint")
      : describeProfile(profile);
  const profileColor = profile.color ?? null;
  const leading = useMemo(
    () => (
      <View style={styles.leadingSlot}>
        <IdentityIconBadge icon={UserRound} color={profileColor} size="md" />
      </View>
    ),
    [profileColor],
  );
  return (
    <View testID={`browser-profile-row-${profile.id}`}>
      <SettingsRow leading={leading} label={profile.name} hint={meta}>
        <View style={styles.rowControls}>
          {action}
          {inTab === true ? <StatusBadge label="This tab" /> : null}
          {inTab === false ? (
            <Button
              variant="outline"
              size="sm"
              accessibilityLabel={`Use ${profile.name} in this tab`}
              disabled={!canUse || state.busy || state.loading}
              onPress={use}
            >
              Use in this tab
            </Button>
          ) : null}
          <ProfileMenu
            profile={profile}
            busy={state.busy || state.loading}
            onEdit={onEdit}
            onImport={onImport}
            onRemove={onRemove}
            onClearData={onClearData}
          />
        </View>
      </SettingsRow>
      <View style={styles.details}>
        {profile.activeTabs ? (
          <View style={styles.blocked}>
            <Text style={[settingsStyles.rowHint, styles.blockedText]}>{blockedHint(profile)}</Text>
            <Button variant="ghost" size="sm" disabled={state.busy} onPress={onCheck}>
              Check again
            </Button>
          </View>
        ) : null}
        {editing ? (
          <NameEditor
            key={editing}
            model={model}
            state={state}
            label={editing === "rename" ? "New name" : "Name for the copy"}
            hint={editing === "clone" ? cloneHint(profile.name) : undefined}
            submitLabel={editing === "rename" ? "Rename" : "Clone cookies"}
            onCancel={onCancelEditor}
            onSubmit={onSubmitEditor}
          />
        ) : null}
        {reviewing ? (
          <BrowserProfileCookieReview
            model={model}
            state={state}
            review={reviewing}
            profile={profile}
          />
        ) : null}
        {children}
      </View>
    </View>
  );
}

/** Only the actions this profile allows right now; no menu when there are none. */
function ProfileMenu({
  profile,
  busy,
  onEdit,
  onImport,
  onRemove,
  onClearData,
}: {
  profile: BrowserIdentity;
  busy: boolean;
  onEdit(editor: Editor): void;
  onImport(profileId: string): void;
  onRemove(profileId: string): void;
  onClearData(profileId: string): void;
}) {
  const named = profile.id !== "default";
  const idle = !profile.activeTabs;
  const handlers = useMemo(
    () => ({
      rename: () => onEdit({ kind: "rename", profileId: profile.id }),
      clone: () => onEdit({ kind: "clone", profileId: profile.id }),
      importCookies: () => onImport(profile.id),
      clearData: () => onClearData(profile.id),
      remove: () => onRemove(profile.id),
    }),
    [profile.id, onEdit, onImport, onRemove, onClearData],
  );
  if (!named && !idle) return <View style={styles.menuSlot} />;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        style={styles.menuSlot}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={`Actions for ${profile.name}`}
        testID={`browser-profile-menu-${profile.id}`}
      >
        <ThemedMore />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        width={240}
        testID={`browser-profile-menu-${profile.id}-content`}
      >
        {named ? (
          <DropdownMenuItem
            onSelect={handlers.rename}
            testID={`browser-profile-rename-${profile.id}`}
          >
            Rename
          </DropdownMenuItem>
        ) : null}
        {idle ? (
          <DropdownMenuItem
            onSelect={handlers.clone}
            testID={`browser-profile-clone-${profile.id}`}
          >
            Clone cookies to new profile
          </DropdownMenuItem>
        ) : null}
        {idle ? (
          <DropdownMenuItem
            onSelect={handlers.importCookies}
            testID={`browser-profile-import-${profile.id}`}
          >
            Import cookie file
          </DropdownMenuItem>
        ) : null}
        {named && idle ? (
          <DropdownMenuItem
            destructive
            onSelect={handlers.clearData}
            testID={`browser-profile-clear-${profile.id}`}
          >
            Clear data
          </DropdownMenuItem>
        ) : null}
        {named && idle ? (
          <DropdownMenuItem
            destructive
            onSelect={handlers.remove}
            testID={`browser-profile-delete-${profile.id}`}
          >
            Delete profile
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NameEditor({
  model,
  state,
  label,
  hint,
  submitLabel,
  onCancel,
  onSubmit,
}: {
  model: BrowserProfilesFormModel;
  state: BrowserProfilesFormState;
  label: string;
  hint?: string;
  submitLabel: string;
  onCancel(): void;
  onSubmit(): void;
}) {
  return (
    <View style={styles.stack}>
      <Field label={label}>
        <FormTextInput
          key={state.nameKey}
          initialValue={state.name}
          onChangeText={model.setName}
          onSubmitEditing={onSubmit}
          placeholder="Customer test account"
          accessibilityLabel={label}
          autoFocus
          editable={!state.busy}
        />
      </Field>
      {hint ? <Text style={settingsStyles.rowHint}>{hint}</Text> : null}
      <View style={styles.actions}>
        <Button variant="default" disabled={state.busy || !state.name.trim()} onPress={onSubmit}>
          {submitLabel}
        </Button>
        <Button variant="ghost" disabled={state.busy} onPress={onCancel}>
          Cancel
        </Button>
      </View>
    </View>
  );
}

export function confirmProfileSwitch() {
  return confirmDialog({
    title: "Switch browser profile?",
    message:
      "This reloads the current tab in the selected identity. Unsaved page changes and browser history in this tab may be lost.",
    confirmLabel: "Switch profile",
  });
}

function cloneHint(from: string) {
  return `Copies sign-ins from ${from} into the new profile. Other site data stays in ${from}.`;
}

function confirmProfileClone({ source, name }: { source: string; name: string }) {
  return confirmDialog({
    title: "Clone profile cookies?",
    message: `Copy sign-ins from ${source} to a new profile "${name}"? Local storage, IndexedDB, service workers, cache, permissions and partitioned cookies are not copied. Close the source tabs first.`,
    confirmLabel: "Clone cookies",
  });
}

function confirmProfileDataClear(name: string) {
  return confirmDialog({
    title: "Clear browser profile data?",
    message: `This signs ${name} out of every site and removes its saved site data on this device. The profile stays. This cannot be undone.`,
    confirmLabel: "Clear data",
    destructive: true,
  });
}

function confirmProfileRemoval() {
  return confirmDialog({
    title: "Delete browser profile?",
    message:
      "This clears this profile's saved site data and sign-ins on this device. Close its tabs and popup windows first. This cannot be undone.",
    confirmLabel: "Delete profile",
    destructive: true,
  });
}

function CookieDomainRow({
  model,
  domain,
  count,
  selected,
  busy,
}: {
  model: BrowserProfilesFormModel;
  domain: string;
  count: number;
  selected: boolean;
  busy: boolean;
}) {
  const select = useCallback(
    (checked: boolean) => model.selectDomain(domain, checked),
    [model, domain],
  );
  return (
    <View style={styles.domain}>
      <Switch
        value={selected}
        onValueChange={select}
        accessibilityLabel={`Replace ${domain}`}
        disabled={busy}
      />
      <Text style={styles.domainText}>
        {domain} · {count} cookies
      </Text>
    </View>
  );
}

function BrowserProfileCookieReview({
  model,
  state,
  review,
  profile,
}: {
  model: BrowserProfilesFormModel;
  state: BrowserProfilesFormState;
  review: CookieImportReview;
  profile: BrowserIdentity;
}) {
  const importCookies = useCallback(() => {
    void model.importCookies();
  }, [model]);
  return (
    <View style={styles.review}>
      <Text style={styles.heading}>Review cookie replacement</Text>
      <Text style={settingsStyles.rowHint}>
        Replace cookies only on the selected exact domains in {profile.name}. Other domains remain
        signed in. JSON and Netscape exports contain sensitive sign-in data.
      </Text>
      {review.domains.map((item) => (
        <CookieDomainRow
          key={item.domain}
          model={model}
          domain={item.domain}
          count={item.count}
          selected={state.domains.includes(item.domain)}
          busy={state.busy}
        />
      ))}
      {review.omissions.map((item) => (
        <Text key={item.reason} style={settingsStyles.rowHint}>
          {item.count} omitted: {item.reason}
        </Text>
      ))}
      {review.domains.length === 0 ? (
        <Text style={settingsStyles.rowHint}>
          No supported cookies to import. Sign in directly in this profile.
        </Text>
      ) : null}
      <View style={styles.actions}>
        {review.domains.length > 0 ? (
          <Button
            variant="default"
            disabled={state.busy || state.domains.length === 0}
            onPress={importCookies}
          >
            Replace selected cookies
          </Button>
        ) : null}
        <Button variant="ghost" disabled={state.busy} onPress={model.cancelReview}>
          Cancel import
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  leadingSlot: {
    width: ICON_SIZE.md,
    alignItems: "center",
    justifyContent: "center",
  },
  details: {
    paddingHorizontal: theme.spacing[3],
  },
  panel: { flexShrink: 1, minWidth: 0 },
  row: {
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
  },
  rowControls: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
  // Keeps every row's trailing controls on one rail, with or without a menu.
  menuSlot: {
    width: bySizing({ touch: 44, pointer: 28 }),
    height: bySizing({ touch: 44, pointer: 28 }),
    borderRadius: theme.borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  blocked: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: theme.spacing[2],
  },
  blockedText: { flexShrink: 1, marginTop: 0 },
  stack: { gap: theme.spacing[2] },
  modalBody: { gap: theme.spacing[4] },
  modalFooter: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
  start: { alignSelf: "flex-start" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  review: {
    gap: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[3],
  },
  heading: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  domain: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  domainText: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
    flexShrink: 1,
  },
}));
