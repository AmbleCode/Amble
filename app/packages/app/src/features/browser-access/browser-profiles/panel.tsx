import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { StatusBadge } from "@/components/ui/status-badge";
import { useIsCompactFormFactor } from "@/constants/layout";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { settingsStyles } from "@/styles/settings";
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

function OpenBrowserProfilesPanel({
  bridge,
  initialProfileId = "default",
  switchTarget,
  heading = true,
  active,
}: BrowserProfilesPanelProps & { bridge: BrowserProfilesBridge }) {
  const model = useBrowserProfilesModel(bridge, initialProfileId);
  const presented = useRetainedPanelActive();
  useRefreshWhenRevealed(model, presented, active);
  const currentTarget = useCurrentSwitchTarget(switchTarget, presented);
  const compact = useIsCompactFormFactor();
  const fieldSize = compact ? "md" : "sm";
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const profile = state.profiles.find((item) => item.id === state.selectedId);
  const unavailable = !profile || state.loading;
  const selectedDisplay = useMemo(() => (profile ? { label: profile.name } : null), [profile]);
  const profileOptions = useMemo(
    () =>
      state.profiles.map((item) => ({
        id: item.id,
        value: item.id,
        label: item.name,
        description: `${item.activeTabs} active tabs or windows`,
      })),
    [state.profiles],
  );
  const refresh = useCallback(() => {
    void model.refresh();
  }, [model]);
  const reviewImport = useCallback(() => {
    void model.reviewImport();
  }, [model]);
  const switchSelected = useCallback(() => {
    if (currentTarget) void model.switchProfile(currentTarget, confirmProfileSwitch);
  }, [model, currentTarget]);
  return (
    <View style={styles.panel}>
      <SettingsSection title="Browser profiles" heading={heading}>
        <View style={styles.fields}>
          <View style={styles.selection}>
            <SelectField
              label="Profile"
              value={state.selectedId}
              selectedDisplay={selectedDisplay}
              options={profileOptions}
              onChange={model.selectProfile}
              placeholder="Select a profile"
              emptyText="No browser profiles available"
              loading={state.loading}
              disabled={state.busy}
              size={fieldSize}
            />
            <View style={styles.actions}>
              <Button
                size={fieldSize}
                variant="ghost"
                disabled={state.busy || state.loading}
                onPress={refresh}
              >
                Refresh
              </Button>
              {currentTarget ? (
                <Button
                  size={fieldSize}
                  variant="outline"
                  disabled={
                    !presented ||
                    unavailable ||
                    state.busy ||
                    state.selectedId === currentTarget.currentProfileId
                  }
                  onPress={switchSelected}
                >
                  Use in this tab
                </Button>
              ) : null}
            </View>
            {profile?.activeTabs ? (
              <Text style={settingsStyles.rowHint}>
                Close this profile’s tabs and windows before cloning, importing cookies or deleting
                it.
              </Text>
            ) : null}
            <ProfileMetadata profile={profile} />
          </View>
          <View style={styles.management}>
            <Field label="Profile name">
              <FormTextInput
                key={state.nameKey}
                initialValue={state.name}
                onChangeText={model.setName}
                placeholder="Customer test account"
                accessibilityLabel="Profile name"
                size={fieldSize}
                editable={!state.busy}
              />
            </Field>
            <BrowserProfileNameActions
              model={model}
              state={state}
              fieldSize={fieldSize}
              unavailable={unavailable}
              profile={profile}
            />
            <Text style={settingsStyles.rowHint}>{cloneHint(profile?.name)}</Text>
          </View>
          <View style={styles.signInData}>
            <View style={styles.actions}>
              <Button
                size={fieldSize}
                variant="outline"
                disabled={unavailable || state.busy || Boolean(profile?.activeTabs)}
                onPress={reviewImport}
              >
                Import cookie file
              </Button>
              <BrowserProfileDeleteAction
                model={model}
                state={state}
                fieldSize={fieldSize}
                unavailable={unavailable}
                profile={profile}
              />
            </View>
            {state.review ? (
              <BrowserProfileCookieReview
                model={model}
                state={state}
                review={state.review}
                profile={profile}
                fieldSize={fieldSize}
              />
            ) : null}
          </View>
          {state.busy ? (
            <Text accessibilityLiveRegion="polite" style={settingsStyles.rowHint}>
              Updating browser profiles…
            </Text>
          ) : null}
          {state.error ? (
            <Text accessibilityRole="alert" style={settingsStyles.rowError}>
              {state.error}
            </Text>
          ) : null}
          {state.status ? (
            <Text accessibilityLiveRegion="polite" style={settingsStyles.rowHint}>
              {state.status}
            </Text>
          ) : null}
        </View>
      </SettingsSection>
    </View>
  );
}

function ProfileMetadata({ profile }: { profile: BrowserIdentity | undefined }) {
  if (!profile) return null;
  return (
    <View style={styles.profileMetadata}>
      <StatusBadge
        label={profile.id === "default" ? "Default profile" : "Named profile"}
        size="xs"
      />
      <Text style={settingsStyles.rowHint}>{profile.activeTabs} active tabs or windows</Text>
    </View>
  );
}

function confirmProfileSwitch() {
  return confirmDialog({
    title: "Switch browser profile?",
    message:
      "This reloads the current tab in the selected identity. Unsaved page changes and browser history in this tab may be lost.",
    confirmLabel: "Switch profile",
  });
}

function cloneHint(source: string | undefined) {
  const from = source ?? "the selected profile";
  return `Copies sign-ins from ${from} into a new profile named above. Other site data stays in ${from}.`;
}

function confirmProfileClone({ source, name }: { source: string; name: string }) {
  return confirmDialog({
    title: "Clone profile cookies?",
    message: `Copy sign-ins from ${source} to a new profile "${name}"? Local storage, IndexedDB, service workers, cache, permissions and partitioned cookies are not copied. Close the source tabs first.`,
    confirmLabel: "Clone cookies",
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

interface ProfileActionsProps {
  model: BrowserProfilesFormModel;
  state: BrowserProfilesFormState;
  fieldSize: "md" | "sm";
  unavailable: boolean;
  profile: BrowserIdentity | undefined;
}

function BrowserProfileNameActions({
  model,
  state,
  fieldSize,
  unavailable,
  profile,
}: ProfileActionsProps) {
  const handlers = useMemo(
    () => ({
      create: () => {
        void model.create();
      },
      rename: () => {
        void model.rename();
      },
      clone: () => {
        void model.clone(confirmProfileClone);
      },
    }),
    [model],
  );
  const unnamed = !state.name.trim();
  return (
    <View style={styles.actions}>
      <Button
        size={fieldSize}
        variant="default"
        disabled={state.busy || unnamed}
        onPress={handlers.create}
      >
        Create profile
      </Button>
      <Button
        size={fieldSize}
        variant="outline"
        disabled={unavailable || state.busy || unnamed || profile?.id === "default"}
        onPress={handlers.rename}
      >
        Rename
      </Button>
      <Button
        size={fieldSize}
        variant="outline"
        disabled={unavailable || state.busy || unnamed || Boolean(profile?.activeTabs)}
        onPress={handlers.clone}
      >
        Clone cookies to new profile
      </Button>
    </View>
  );
}

function BrowserProfileDeleteAction({
  model,
  state,
  fieldSize,
  unavailable,
  profile,
}: ProfileActionsProps) {
  const remove = useCallback(() => {
    void model.remove(confirmProfileRemoval);
  }, [model]);
  return (
    <Button
      size={fieldSize}
      variant="outline"
      disabled={
        unavailable || state.busy || profile?.id === "default" || Boolean(profile?.activeTabs)
      }
      onPress={remove}
    >
      Delete profile
    </Button>
  );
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
  fieldSize,
}: {
  model: BrowserProfilesFormModel;
  state: BrowserProfilesFormState;
  review: CookieImportReview;
  profile: BrowserIdentity | undefined;
  fieldSize: "md" | "sm";
}) {
  const importCookies = useCallback(() => {
    void model.importCookies();
  }, [model]);
  return (
    <View style={styles.review}>
      <Text style={styles.heading}>Review cookie replacement</Text>
      <Text style={settingsStyles.rowHint}>
        Replace cookies only on the selected exact domains in {profile?.name}. Other domains remain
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
        <Button
          size={fieldSize}
          variant="outline"
          disabled={state.busy || state.domains.length === 0}
          onPress={importCookies}
        >
          Replace selected cookies
        </Button>
        <Button size={fieldSize} variant="ghost" disabled={state.busy} onPress={model.cancelReview}>
          Cancel import
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  panel: { flexShrink: 1, minWidth: 0 },
  fields: { gap: theme.spacing[3] },
  selection: {
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  profileMetadata: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  management: { gap: theme.spacing[3], paddingVertical: theme.spacing[2] },
  signInData: {
    gap: theme.spacing[3],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  review: {
    gap: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[4],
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
