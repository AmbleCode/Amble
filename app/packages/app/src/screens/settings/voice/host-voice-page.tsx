import { useMemo, useCallback, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { StyleSheet } from "react-native-unistyles";
import type { SpeechSettingsPatch } from "@getpaseo/protocol/speech/rpc-schemas";
import { SettingsCard, SettingsInfoTip, SettingsRow, SettingsSection } from "@/components/settings";
import { SettingsDetailRow } from "./settings-detail-row";
import { Alert } from "@/components/ui/alert";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/contexts/toast-api-context";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { SpeechProviderSheet } from "./speech-provider-sheet";
import { useLocalSpeechModels } from "./use-local-speech-models";
import { useSpeechSettings } from "./use-speech-settings";
import {
  getSpeechSite,
  summarizeSpeechSite,
  type SpeechSiteId,
  type SpeechSiteSummary,
} from "./voice-settings";

type SavePatch = (patch: SpeechSettingsPatch) => Promise<unknown>;
const EMPTY_ENV_OVERRIDES: Record<string, string> = {};

// The sheet mounts fresh for every open (docs/forms.md); `openCount` keys each mount.
interface OpenSheet {
  siteId: SpeechSiteId;
  visible: boolean;
  openCount: number;
}

export type HostVoicePageState =
  | "offline"
  | "offline-last-known"
  | "update-host"
  | "owner-required"
  | "load-error"
  | "loading"
  | "ready";

const OWNER_DENIED_PATTERN = /permission|management access/i;

/** Which page the selected computer gets; only "ready" may send speech.* RPCs. */
export function resolveHostVoicePageState(input: {
  isConnected: boolean;
  supported: boolean;
  hasSettings: boolean;
  error: Error | null;
}): HostVoicePageState {
  // Capability is only known from a live handshake, so an offline host is never "needs an update".
  if (!input.isConnected) {
    return input.supported && input.hasSettings ? "offline-last-known" : "offline";
  }
  if (!input.supported) return "update-host";
  if (input.error && !input.hasSettings) {
    return OWNER_DENIED_PATTERN.test(input.error.message) ? "owner-required" : "load-error";
  }
  return input.hasSettings ? "ready" : "loading";
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function HostVoicePage({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  // Beside the switch it explains: the section has no heading of its own to carry it.
  const voiceModeInfo = useMemo(
    () => (
      <SettingsInfoTip
        title={t("settings.voice.voiceMode.title")}
        info={t("settings.voice.voiceMode.info")}
        testID="voice-voice-mode-info"
      />
    ),
    [t],
  );
  const toast = useToast();
  const isConnected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "speechSettings");
  const speech = useSpeechSettings(serverId, supported);
  const { update: updateSpeech } = speech;
  const localModels = useLocalSpeechModels(serverId);
  const { refresh: refreshModels } = localModels;
  const [sheet, setSheet] = useState<OpenSheet | null>(null);

  // Selecting a model changes which models are in use, so the catalog is re-read after a save.
  const save = useCallback<SavePatch>(
    async (patch) => {
      await updateSpeech(patch);
      refreshModels();
    },
    [updateSpeech, refreshModels],
  );
  const saveSwitch = useCallback(
    (patch: SpeechSettingsPatch) => {
      save(patch).catch((error: unknown) => {
        toast.error(`${t("settings.voice.saveError")}: ${errorMessage(error)}`);
      });
    },
    [save, t, toast],
  );
  const setDictationEnabled = useCallback(
    (enabled: boolean) => saveSwitch({ dictation: { enabled } }),
    [saveSwitch],
  );
  const setVoiceModeEnabled = useCallback(
    (enabled: boolean) => saveSwitch({ voiceMode: { enabled } }),
    [saveSwitch],
  );
  const openSheet = useCallback((siteId: SpeechSiteId) => {
    setSheet((current) => ({
      siteId,
      visible: true,
      openCount: (current?.openCount ?? 0) + 1,
    }));
  }, []);
  const closeSheet = useCallback(() => {
    setSheet((current) => (current ? { ...current, visible: false } : null));
  }, []);
  const dismissSheet = useCallback(() => setSheet(null), []);

  const pageState = resolveHostVoicePageState({
    isConnected,
    supported,
    hasSettings: Boolean(speech.settings?.features),
    error: speech.error,
  });
  if (pageState === "offline") {
    return <Alert size="md" variant="warning" title={t("settings.voice.offline")} />;
  }
  if (pageState === "update-host") {
    return (
      <Alert
        size="md"
        variant="warning"
        title={t("settings.voice.needsUpdate")}
        description={t("settings.voice.updateHost")}
        testID="voice-needs-update"
      />
    );
  }
  if (pageState === "owner-required") {
    return (
      <Alert
        size="md"
        variant="warning"
        title={t("settings.voice.ownerRequired")}
        testID="voice-owner-required"
      />
    );
  }
  if (pageState === "load-error") {
    return (
      <Alert
        size="md"
        variant="warning"
        title={t("settings.voice.loadError")}
        description={speech.error?.message}
      />
    );
  }
  const features = speech.settings?.features;
  if (pageState === "loading" || !features) {
    return (
      <View style={styles.loading}>
        <LoadingSpinner size="large" color={styles.spinnerColor.color} />
      </View>
    );
  }
  const readOnly = pageState === "offline-last-known";
  const envOverrides = speech.settings?.envOverrides ?? EMPTY_ENV_OVERRIDES;
  const siteRow = (siteId: SpeechSiteId, label: string) => (
    <SpeechSiteRow
      siteId={siteId}
      label={label}
      summary={summarizeSpeechSite({
        siteId,
        site: getSpeechSite(features, siteId),
        envOverrides,
        localModels: localModels.models,
      })}
      onOpen={openSheet}
      readOnly={readOnly}
    />
  );
  const sheetSite = sheet ? getSpeechSite(features, sheet.siteId) : null;

  return (
    <View testID="voice-settings">
      {readOnly ? (
        <Alert
          size="md"
          variant="warning"
          title={t("settings.voice.offlineLastKnown")}
          testID="voice-offline-last-known"
        />
      ) : null}
      <SettingsSection
        title={t("settings.voice.dictation.title")}
        heading={false}
        testID="voice-dictation"
      >
        <SettingsCard>
          <FeatureSwitchRow
            label={t("settings.voice.dictation.enabled")}
            hint={t("settings.voice.dictation.enabledHint")}
            envVar={envOverrides["features.dictation.enabled"]}
            value={features.dictation.enabled}
            onChange={setDictationEnabled}
            readOnly={readOnly}
          />
          {siteRow("dictation.stt", t("settings.voice.sites.dictationStt"))}
        </SettingsCard>
      </SettingsSection>
      <SettingsSection
        title={t("settings.voice.voiceMode.title")}
        heading={false}
        testID="voice-voice-mode"
      >
        <SettingsCard>
          <FeatureSwitchRow
            label={t("settings.voice.voiceMode.enabled")}
            labelAccessory={voiceModeInfo}
            hint={t("settings.voice.voiceMode.enabledHint")}
            envVar={envOverrides["features.voiceMode.enabled"]}
            value={features.voiceMode.enabled}
            onChange={setVoiceModeEnabled}
            readOnly={readOnly}
          />
          {siteRow("voiceMode.stt", t("settings.voice.sites.voiceModeStt"))}
          {siteRow("voiceMode.tts", t("settings.voice.sites.voiceModeTts"))}
        </SettingsCard>
      </SettingsSection>
      {sheet && sheetSite && sheetSite.provider !== "unknown" ? (
        <SpeechProviderSheet
          key={sheet.openCount}
          title={siteLabel(t, sheet.siteId)}
          serverId={serverId}
          siteId={sheet.siteId}
          site={sheetSite}
          envOverrides={envOverrides}
          localModels={localModels}
          visible={sheet.visible}
          onClose={closeSheet}
          onDismiss={dismissSheet}
          save={save}
        />
      ) : null}
    </View>
  );
}

function siteLabel(t: TFunction, siteId: SpeechSiteId): string {
  switch (siteId) {
    case "dictation.stt":
      return t("settings.voice.sites.dictationStt");
    case "voiceMode.stt":
      return t("settings.voice.sites.voiceModeStt");
    case "voiceMode.tts":
      return t("settings.voice.sites.voiceModeTts");
  }
}

function FeatureSwitchRow({
  label,
  hint,
  envVar,
  value,
  onChange,
  readOnly,
  labelAccessory,
}: {
  labelAccessory?: ReactNode;
  label: string;
  hint: string;
  envVar: string | undefined;
  value: boolean;
  onChange: (value: boolean) => void;
  readOnly: boolean;
}) {
  const { t } = useTranslation();
  return (
    <SettingsRow
      label={label}
      labelAccessory={labelAccessory}
      hint={envVar ? t("settings.voice.setBy", { name: envVar }) : hint}
    >
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={Boolean(envVar) || readOnly}
        accessibilityLabel={label}
      />
    </SettingsRow>
  );
}

function SpeechSiteRow({
  siteId,
  label,
  summary,
  onOpen,
  readOnly,
}: {
  siteId: SpeechSiteId;
  label: string;
  summary: SpeechSiteSummary;
  onOpen: (siteId: SpeechSiteId) => void;
  readOnly: boolean;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => onOpen(siteId), [onOpen, siteId]);
  return (
    <SettingsDetailRow
      label={label}
      summary={summaryLabel(t, summary)}
      onPress={open}
      disabled={summary.kind === "unknown" || readOnly}
      testID={`voice-site-${siteId}`}
    />
  );
}

function summaryLabel(t: TFunction, summary: SpeechSiteSummary): string {
  switch (summary.kind) {
    case "local":
      return summary.model
        ? `${t("settings.voice.providers.local")} · ${summary.model}`
        : t("settings.voice.providers.local");
    case "openai":
      return `${t("settings.voice.providers.openai")} · ${
        summary.missingKey ? t("settings.voice.openai.missingKey") : summary.model
      }`;
    case "unknown":
      return t("settings.voice.unknownProvider", { provider: summary.provider });
  }
}

const styles = StyleSheet.create((theme) => ({
  loading: {
    paddingVertical: theme.spacing[8],
    alignItems: "center",
  },
  spinnerColor: {
    color: theme.colors.foregroundMuted,
  },
}));
