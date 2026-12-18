import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import * as Clipboard from "expo-clipboard";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  LINK_LIFETIMES,
  publicLinkExpiry,
  schedulePublicLinkExpiry,
  type LinkLifetime,
} from "./expiry";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { settingsStyles } from "@/styles/settings";
import { getElectronHost } from "@/desktop/electron/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { confirmDialog } from "@/utils/confirm-dialog";
import { useToast } from "@/contexts/toast-context";

interface Service {
  workspaceId: string;
  scriptName: string;
  enabled: boolean;
  expiresAt: number | null;
}
const code = "PUBLIC_LINK_UNAVAILABLE";

/** Nobody asked this computer for public links, so there is nothing to explain or control. */
const NOT_SET_UP = "public_address_not_set";

export function PublicLinkControls(props: Parameters<typeof PublicLinkForm>[0]) {
  return (
    <PublicLinkForm
      key={JSON.stringify([props.serverId, props.workspaceId, props.scriptName])}
      {...props}
    />
  );
}

function PublicLinkForm({
  serverId,
  workspaceId,
  scriptName,
  allowStopped = false,
}: {
  serverId: string;
  workspaceId: string;
  scriptName: string;
  allowStopped?: boolean;
}) {
  const local = useIsLocalDaemon(serverId);
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const request = getElectronHost()?.remoteOwner?.publicLinks;
  const toast = useToast();
  const { t } = useTranslation();
  const [state, setState] = useState<Service | null>(null);
  const [pending, setPending] = useState(false);
  const acting = useRef(false);
  const loadGeneration = useRef(0);
  const [failed, setFailed] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const [notMounted, setNotMounted] = useState<string | null>(null);
  const [lifetime, setLifetime] = useState<LinkLifetime>("never");
  const [customHours, setCustomHours] = useState("");
  const expiry = publicLinkExpiry(lifetime, customHours);
  const reload = useCallback(async () => {
    if (!request) return;
    const generation = ++loadGeneration.current;
    try {
      const result = await request();
      if (generation !== loadGeneration.current) return;
      setNotMounted(result.disabledReason ?? null);
      setState(
        result.services?.find(
          (service) => service.workspaceId === workspaceId && service.scriptName === scriptName,
        ) ?? (allowStopped ? { workspaceId, scriptName, enabled: false, expiresAt: null } : null),
      );
      setFailed(false);
    } catch (error) {
      if (generation !== loadGeneration.current) return;
      if (error instanceof Error && error.message.includes("PUBLIC_LINK_HOST_UNSUPPORTED"))
        setUnsupported(true);
      else setFailed(true);
    }
  }, [request, workspaceId, scriptName, allowStopped]);
  useEffect(() => {
    if (local) void reload();
  }, [local, reload]);
  const savedExpiry = activeExpiry(state);
  useEffect(() => {
    if (savedExpiry === null) return;
    return schedulePublicLinkExpiry(savedExpiry, () => {
      setState((current) => (current ? { ...current, enabled: false, expiresAt: null } : null));
      void reload();
    });
  }, [savedExpiry, reload]);
  const act = useCallback(
    async (action: "enable" | "copy" | "stop") => {
      if (!request || acting.current) return;
      acting.current = true;
      setPending(true);
      try {
        if (action === "enable") {
          if (publicLinkExpiry(lifetime, customHours).error) return;
          const confirmed = await confirmDialog({
            title: "Make public link?",
            message: `Anyone who opens this invitation within five minutes can use ${scriptName} ${lifetime === "never" ? "until you stop sharing" : "until the selected access expiry"}. The invitation works once. This app may expose data.`,
            confirmLabel: "Make public link",
            cancelLabel: "Cancel",
          });
          if (!confirmed) return;
        }
        const selection = publicLinkExpiry(lifetime, customHours);
        if (action === "enable" && selection.error) return;
        loadGeneration.current++;
        const result = await request({
          action,
          workspaceId,
          scriptName,
          ...(action === "enable" ? { expiresAt: selection.expiresAt } : {}),
        });
        setState((current) =>
          current
            ? {
                ...current,
                enabled: action !== "stop",
                expiresAt: action === "enable" ? selection.expiresAt : current.expiresAt,
              }
            : current,
        );
        await reload();
        if (result.url) {
          try {
            await Clipboard.setStringAsync(result.url);
            toast.show("Invitation copied. Open it once within five minutes.");
          } catch {
            toast.show(
              "Access was saved, but the invitation could not be copied. Use Copy new invitation to try again.",
              { variant: "error" },
            );
          }
        }
      } catch {
        await reload();
        setFailed(true);
        toast.show(`${code}: Check the saved access before trying again.`, { variant: "error" });
      } finally {
        acting.current = false;
        setPending(false);
      }
    },
    [request, scriptName, workspaceId, reload, toast, lifetime, customHours],
  );
  const copyOrEnable = useCallback(() => {
    void act(state?.enabled ? "copy" : "enable");
  }, [act, state?.enabled]);
  const stop = useCallback(() => {
    void act("stop");
  }, [act]);
  if (!local || !request || unsupported || notMounted === NOT_SET_UP) return null;
  if (notMounted)
    return (
      <View style={settingsStyles.card} testID="public-link-not-mounted">
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>{t("publicLinks.notMountedTitle")}</Text>
          <Text style={settingsStyles.rowHint}>
            {t(
              notMounted === "daemon_password_required"
                ? "publicLinks.notMountedPassword"
                : "publicLinks.notMountedListener",
            )}
          </Text>
          <Text style={settingsStyles.diagnosticCode}>{t("publicLinks.notMountedCode")}</Text>
        </View>
      </View>
    );
  if (!state) return <PublicLinkError failed={failed} pending={pending} onReload={reload} />;
  return (
    <View style={[settingsStyles.row, styles.form]} testID={`public-link-${scriptName}`}>
      <View style={styles.content}>
        <Text style={settingsStyles.rowTitle}>Public link · {state.enabled ? "On" : "Off"}</Text>
        <Text style={settingsStyles.rowHint}>{accessLifetimeLabel(state)}</Text>
        <Text style={settingsStyles.rowHint}>
          Each invitation works once within five minutes. Copy a new invitation if it expires;
          accepted access keeps its selected lifetime.
        </Text>
        {!state.enabled ? (
          <>
            <SelectField
              label="App access expires"
              value={lifetime}
              selectedDisplay={LINK_LIFETIMES.find((item) => item.value === lifetime) ?? null}
              options={LINK_LIFETIMES}
              onChange={setLifetime}
              disabled={pending}
              size={size}
              placeholder="Choose access lifetime"
              emptyText="No durations available"
              triggerTestID="public-link-lifetime"
            />
            {lifetime === "custom" ? (
              <Field label="Access duration in hours" error={expiry.error}>
                <FormTextInput
                  size={size}
                  initialValue={customHours}
                  onChangeText={setCustomHours}
                  editable={!pending}
                  accessibilityLabel="App access duration in hours"
                  placeholder="Hours, e.g. 2 or 0.5"
                  testID="public-link-custom-hours"
                />
              </Field>
            ) : null}
          </>
        ) : null}
        <PublicLinkError failed={failed} pending={pending} onReload={reload} />
      </View>
      <View style={styles.actions}>
        <Button
          size={size}
          variant="outline"
          disabled={pending || failed || (!state.enabled && Boolean(expiry.error))}
          onPress={copyOrEnable}
        >
          {state.enabled ? "Copy new invitation" : "Make public link…"}
        </Button>
        {state.enabled ? (
          <Button size={size} variant="ghost" disabled={pending} onPress={stop}>
            Stop public link
          </Button>
        ) : null}
      </View>
    </View>
  );
}

function activeExpiry(state: Service | null): number | null {
  return state?.enabled ? state.expiresAt : null;
}

function accessLifetimeLabel(state: Service): string {
  if (!state.enabled)
    return "Choose how long people can use this app after accepting an invitation.";
  if (state.expiresAt === null) return "Access lasts until you stop sharing.";
  return `Access ends ${new Date(state.expiresAt).toLocaleString()}.`;
}

function PublicLinkError({
  failed,
  pending,
  onReload,
}: {
  failed: boolean;
  pending: boolean;
  onReload: () => Promise<void>;
}) {
  if (!failed) return null;
  return (
    <View style={styles.content}>
      <Text accessibilityRole="alert" style={settingsStyles.rowError}>
        Public link settings could not be confirmed. Check again before changing access. ({code})
      </Text>
      <Button size="sm" variant="outline" disabled={pending} onPress={onReload}>
        Check public link settings
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  form: { flexDirection: "column", alignItems: "stretch", gap: theme.spacing[3] },
  content: { minWidth: 0, gap: theme.spacing[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));

export function PublicLinkMigrationNotice({ serverId }: { serverId: string }) {
  const local = useIsLocalDaemon(serverId);
  const request = getElectronHost()?.remoteOwner?.publicLinks;
  const { t } = useTranslation();
  const [previous, setPrevious] = useState<Array<{ workspaceId: string; scriptName: string }>>([]);
  const [failed, setFailed] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const [notMounted, setNotMounted] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!local || !request) return;
      try {
        const result = await request();
        if (!active) return;
        setNotMounted(result.disabledReason ?? null);
        setPrevious(
          (result.previouslyPublic ?? []).flatMap((value) => {
            try {
              const pair = JSON.parse(value) as [string, string];
              return [{ workspaceId: pair[0], scriptName: pair[1] }];
            } catch {
              return [];
            }
          }),
        );
      } catch (error) {
        if (!active) return;
        if (error instanceof Error && error.message.includes("PUBLIC_LINK_HOST_UNSUPPORTED"))
          setUnsupported(true);
        else setFailed(true);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [local, request]);
  if (!local || !request || notMounted === NOT_SET_UP) return null;
  if (!previous.length && !failed && !unsupported && !notMounted) return null;
  if (notMounted)
    return (
      <SettingsSection title={t("publicLinks.sectionTitle")}>
        <View style={settingsStyles.card} testID="public-link-not-mounted">
          <View style={settingsStyles.rowContent}>
            <Text style={settingsStyles.rowTitle}>{t("publicLinks.notMountedTitle")}</Text>
            <Text style={settingsStyles.rowHint}>
              {t(
                notMounted === "daemon_password_required"
                  ? "publicLinks.notMountedPassword"
                  : "publicLinks.notMountedListener",
              )}
            </Text>
            <Text style={settingsStyles.diagnosticCode}>{t("publicLinks.notMountedCode")}</Text>
          </View>
        </View>
      </SettingsSection>
    );
  return (
    <SettingsSection title="Public service links">
      <View style={settingsStyles.card} testID="public-link-migration-notice">
        <View style={settingsStyles.row}>
          <View style={settingsStyles.rowContent}>
            <Text style={settingsStyles.rowTitle}>
              {unsupported
                ? "Public links need a newer computer"
                : "Previous public services are now private"}
            </Text>
            <Text style={settingsStyles.rowHint}>
              {unsupported ? (
                "Update this computer to manage public links. Existing app controls remain available."
              ) : (
                <>
                  Public access was turned off during the security update. Review each service
                  before making a new link.
                </>
              )}
            </Text>
            {unsupported ? (
              <Text style={settingsStyles.diagnosticCode}>PUBLIC_LINK_HOST_UNSUPPORTED</Text>
            ) : null}
            {failed ? (
              <Text accessibilityRole="alert" style={settingsStyles.rowError}>
                {code}
              </Text>
            ) : null}
          </View>
        </View>
        {previous.map(({ workspaceId, scriptName }) => (
          <PublicLinkControls
            key={`${workspaceId}:${scriptName}`}
            serverId={serverId}
            workspaceId={workspaceId}
            scriptName={scriptName}
            allowStopped
          />
        ))}
      </View>
    </SettingsSection>
  );
}
