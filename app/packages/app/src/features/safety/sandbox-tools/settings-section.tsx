import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { settingsStyles } from "@/styles/settings";
import type { SandboxToolsSettings, SandboxToolsSnapshot } from "@getpaseo/protocol/sandbox-tools";
import {
  formFromSettings,
  sandboxToolsStatus,
  settingsFromForm,
  type SandboxToolsForm,
} from "./model";

/** The slice of the daemon client this section uses, so it is testable without a socket. */
export interface SandboxToolsClient {
  sandboxTools: {
    get(): Promise<{ snapshot: SandboxToolsSnapshot }>;
    set(settings: SandboxToolsSettings): Promise<{ snapshot: SandboxToolsSnapshot }>;
  };
}

type RenderRows = (rows: ReactNode) => ReactNode;

/**
 * Settings > this computer > Permissions. Owner only, and gated on
 * `server_info.features.sandboxTools`; an older host shows nothing.
 */
export function SandboxToolsSettingsSection({
  serverId,
  renderRows,
}: {
  serverId: string;
  renderRows?: RenderRows;
}) {
  const supported = useHostFeature(serverId, "sandboxTools");
  const isOwner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const client = useHostRuntimeClient(serverId) as SandboxToolsClient | null;
  if (!supported || !isOwner || !client) return renderRows?.(null) ?? null;
  return <Connected key={serverId} client={client} renderRows={renderRows} />;
}

function Connected({
  client,
  renderRows,
}: {
  client: SandboxToolsClient;
  renderRows?: RenderRows;
}) {
  const { t } = useTranslation();
  const [snapshot, setSnapshot] = useState<SandboxToolsSnapshot | null>(null);
  const [form, setForm] = useState<SandboxToolsForm | null>(null);
  const [pending, setPending] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const generation = useRef(0);

  const load = useCallback(async () => {
    const current = ++generation.current;
    setPending(true);
    setFailed(false);
    try {
      const next = await client.sandboxTools.get();
      if (generation.current !== current) return;
      setSnapshot(next.snapshot);
      setForm(formFromSettings(next.snapshot.settings));
    } catch {
      if (generation.current === current) setFailed(true);
    } finally {
      if (generation.current === current) setPending(false);
    }
  }, [client]);

  useEffect(() => {
    void load();
    return () => {
      generation.current += 1;
    };
  }, [load]);

  const save = useCallback(async () => {
    if (!snapshot || !form || pending) return;
    const current = ++generation.current;
    setPending(true);
    setSaveFailed(false);
    setSaved(false);
    try {
      const next = await client.sandboxTools.set(settingsFromForm(form, snapshot.settings));
      if (generation.current !== current) return;
      setSnapshot(next.snapshot);
      setForm(formFromSettings(next.snapshot.settings));
      setSaved(true);
    } catch {
      if (generation.current === current) setSaveFailed(true);
    } finally {
      if (generation.current === current) setPending(false);
    }
  }, [client, form, pending, snapshot]);

  const update = useCallback((patch: Partial<SandboxToolsForm>) => {
    setSaved(false);
    setForm((previous) => (previous ? { ...previous, ...patch } : previous));
  }, []);

  const alphaLabel = t("sandboxTools.alpha");
  const alphaBadge = useMemo(() => <StatusBadge label={alphaLabel} />, [alphaLabel]);
  const statusKey = sandboxToolsStatus(snapshot, failed);
  const message = saveFailed
    ? t("sandboxTools.status.saveFailed")
    : saved
      ? t("sandboxTools.status.saved")
      : t(`sandboxTools.status.${statusKey}`);
  const toggle = useCallback(
    async (enabled: boolean) => {
      if (!snapshot || pending) return;
      const current = ++generation.current;
      setPending(true);
      setSaveFailed(false);
      try {
        const next = await client.sandboxTools.set({ ...snapshot.settings, enabled });
        if (generation.current !== current) return;
        setSnapshot(next.snapshot);
        setForm(formFromSettings(next.snapshot.settings));
      } catch {
        if (generation.current === current) setSaveFailed(true);
      } finally {
        if (generation.current === current) setPending(false);
      }
    },
    [client, pending, snapshot],
  );

  const hasError = failed || saveFailed || statusKey === "invalid" || statusKey === "engineNone";

  const rows = (
    <View testID="sandbox-tools-settings">
      <View style={settingsStyles.row}>
        <View style={settingsStyles.rowContent}>
          <View style={styles.titleRow}>
            <Text style={settingsStyles.rowTitle}>{t("sandboxTools.title")}</Text>
            {alphaBadge}
          </View>
          <Text style={settingsStyles.rowHint}>{t("sandboxTools.hint")}</Text>
          <Text style={settingsStyles.rowHint} testID="sandbox-tools-covered">
            {t("sandboxTools.covered")}
          </Text>
          <Text
            testID="sandbox-tools-status"
            style={hasError ? settingsStyles.rowError : settingsStyles.rowHint}
            accessibilityRole={hasError ? "alert" : "text"}
          >
            {message}
          </Text>
        </View>
        {snapshot ? (
          <Switch
            value={snapshot.settings.enabled}
            onValueChange={(on) => void toggle(on)}
            disabled={pending}
            accessibilityLabel={t("sandboxTools.enable.label")}
            testID="sandbox-tools-enabled"
          />
        ) : null}
      </View>
      {form && snapshot?.settings.enabled ? (
        <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
          <View style={settingsStyles.rowContent}>
            <Field label={t("sandboxTools.mode.label")}>
              <SegmentedControl
                value={form.mode}
                onValueChange={(mode) => update({ mode })}
                options={[
                  { value: "off", label: t("sandboxTools.mode.off"), testID: "sandbox-mode-off" },
                  {
                    value: "non-main",
                    label: t("sandboxTools.mode.nonMain"),
                    testID: "sandbox-mode-non-main",
                  },
                  { value: "all", label: t("sandboxTools.mode.all"), testID: "sandbox-mode-all" },
                ]}
              />
            </Field>
            <Field label={t("sandboxTools.scope.label")}>
              <SegmentedControl
                value={form.scope}
                onValueChange={(scope) => update({ scope })}
                options={[
                  { value: "agent", label: t("sandboxTools.scope.agent") },
                  { value: "session", label: t("sandboxTools.scope.session") },
                  { value: "shared", label: t("sandboxTools.scope.shared") },
                ]}
              />
            </Field>
            <Field label={t("sandboxTools.access.label")}>
              <SegmentedControl
                value={form.workspaceAccess}
                onValueChange={(workspaceAccess) => update({ workspaceAccess })}
                options={[
                  { value: "none", label: t("sandboxTools.access.none") },
                  { value: "ro", label: t("sandboxTools.access.ro") },
                  { value: "rw", label: t("sandboxTools.access.rw") },
                ]}
              />
            </Field>
            <Field label={t("sandboxTools.image.label")} hint={t("sandboxTools.image.hint")}>
              <FormTextInput
                initialValue={form.image}
                onChangeText={(image) => update({ image })}
                accessibilityLabel={t("sandboxTools.image.label")}
                testID="sandbox-image-input"
              />
            </Field>
            <Field label={t("sandboxTools.setup.label")} hint={t("sandboxTools.setup.hint")}>
              <FormTextInput
                initialValue={form.setupCommand}
                onChangeText={(setupCommand) => update({ setupCommand })}
                multiline
                numberOfLines={3}
                accessibilityLabel={t("sandboxTools.setup.label")}
                testID="sandbox-setup-input"
              />
            </Field>
            <Field label={t("sandboxTools.folders.label")} hint={t("sandboxTools.folders.hint")}>
              <FormTextInput
                initialValue={form.folders}
                onChangeText={(folders) => update({ folders })}
                multiline
                numberOfLines={3}
                accessibilityLabel={t("sandboxTools.folders.label")}
                testID="sandbox-folders-input"
              />
            </Field>
            <Button
              variant="outline"
              size="sm"
              onPress={() => void save()}
              disabled={pending}
              testID="sandbox-save"
            >
              {t("sandboxTools.save")}
            </Button>
          </View>
        </View>
      ) : failed ? (
        <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
          <Button variant="outline" size="sm" onPress={() => void load()} disabled={pending}>
            {t("sandboxTools.retry")}
          </Button>
        </View>
      ) : null}
    </View>
  );
  if (renderRows) return renderRows(rows);
  return (
    <SettingsSection title={t("sandboxTools.title")} heading={false}>
      <View style={settingsStyles.card}>{rows}</View>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  titleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
}));
