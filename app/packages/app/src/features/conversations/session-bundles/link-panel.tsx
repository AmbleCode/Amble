import { useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { settingsStyles } from "@/styles/settings";
import type {
  SessionLinkForm,
  SessionLinkLifetime,
  SessionLinkState,
  SessionLinkRecord,
} from "./link-model";

function LinkRow({
  link,
  model,
  pending,
  size,
}: {
  link: SessionLinkRecord;
  model: SessionLinkForm;
  pending: boolean;
  size: "sm" | "md";
}) {
  const { t } = useTranslation();
  const revoke = useCallback(() => model.revoke(link.id), [model, link.id]);
  return (
    <SettingsCard>
      <View style={styles.row}>
        <Text style={styles.text}>{link.title}</Text>
        <Text style={settingsStyles.rowHint}>
          {t("sessionLinks.expires", {
            defaultValue: "Expires {{time}}",
            time: new Date(link.expiresAt).toLocaleString(),
          })}
        </Text>
        <Button
          variant="outline"
          size={size}
          disabled={pending}
          onPress={revoke}
          testID={`session-link-revoke-${link.id}`}
        >
          {t("sessionLinks.revoke", { defaultValue: "Revoke link" })}
        </Button>
      </View>
    </SettingsCard>
  );
}

export function LinkFooterAction({
  model,
  state,
  size,
  disabled,
}: {
  model: SessionLinkForm;
  state: SessionLinkState;
  size: "sm" | "md";
  disabled: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Button
      variant="default"
      size={size}
      disabled={disabled || state.unknownCreation || !model.available}
      loading={state.pending === "create" || state.pending === "copy"}
      onPress={state.created ? model.copy : model.create}
      testID={state.created ? "session-link-copy" : "session-link-create"}
    >
      {state.created
        ? t("sessionLinks.copy", { defaultValue: "Copy link" })
        : t("sessionLinks.create", { defaultValue: "Create link" })}
    </Button>
  );
}

export function SessionLinkPanel({
  model,
  state,
  size,
}: {
  model: SessionLinkForm;
  state: SessionLinkState;
  size: "sm" | "md";
}) {
  const { t } = useTranslation();
  const setLifetime = useCallback(
    (value: string) => model.setLifetime(Number(value) as SessionLinkLifetime),
    [model],
  );
  return (
    <View style={styles.stack}>
      <SettingsSection title={t("sessionLinks.accessTitle", { defaultValue: "Link access" })}>
        <Text style={settingsStyles.rowHint} testID="session-link-access-effect">
          {t("sessionLinks.accessEffect", {
            defaultValue:
              "Anyone with the link can read and copy this selected snapshot until it expires or you revoke it. It is stored with your Amble account and remains available when this computer is offline. Review other sensitive information before creating the link.",
          })}
        </Text>
        <Text style={settingsStyles.rowHint}>
          {t("sessionLinks.excluded", {
            defaultValue:
              "Only the selected visible messages are shared. Tools, reasoning, files, images and computer access are excluded.",
          })}
        </Text>
        <SegmentedControl
          value={String(state.expiresIn)}
          onValueChange={setLifetime}
          size={size}
          options={[
            {
              value: "3600",
              label: t("sessionLinks.oneHour", { defaultValue: "1 hour" }),
              disabled: state.pending !== null,
            },
            {
              value: "86400",
              label: t("sessionLinks.oneDay", { defaultValue: "1 day" }),
              disabled: state.pending !== null,
            },
            {
              value: "604800",
              label: t("sessionLinks.sevenDays", { defaultValue: "7 days" }),
              disabled: state.pending !== null,
            },
          ]}
        />
      </SettingsSection>
      {state.created ? (
        <SettingsCard>
          <View style={styles.row}>
            <Text selectable style={styles.text} testID="session-link-created-url">
              {state.created.url}
            </Text>
            <Text style={settingsStyles.rowHint}>
              {t("sessionLinks.expires", {
                defaultValue: "Expires {{time}}",
                time: new Date(state.created.expiresAt).toLocaleString(),
              })}
            </Text>
            <Button
              variant="outline"
              size={size}
              disabled={state.pending !== null}
              onPress={model.open}
              testID="session-link-open"
            >
              {t("sessionLinks.open", { defaultValue: "Open link" })}
            </Button>
          </View>
        </SettingsCard>
      ) : null}
      {state.error ? (
        <Text accessibilityRole="alert" style={styles.error} testID="session-link-error">
          {state.error}
        </Text>
      ) : null}
      <SettingsDisclosureRow
        title={t("sessionLinks.manage", { defaultValue: "Manage your links" })}
        testID="session-links-manage"
      >
        <View style={styles.stack}>
          <Button
            variant="ghost"
            size={size}
            disabled={state.pending !== null}
            onPress={model.refresh}
            testID="session-links-refresh"
          >
            {t("sessionLinks.refresh", { defaultValue: "Refresh links" })}
          </Button>
          {state.listing === "idle" ? (
            <Text style={settingsStyles.rowHint}>
              {t("sessionLinks.notLoaded", { defaultValue: "Links have not been loaded." })}
            </Text>
          ) : null}
          {state.listing === "loaded" && !state.links.length ? (
            <Text style={settingsStyles.rowHint}>
              {t("sessionLinks.empty", { defaultValue: "No active links." })}
            </Text>
          ) : null}
          {state.links.map((link) => (
            <LinkRow
              key={link.id}
              link={link}
              model={model}
              pending={state.pending !== null}
              size={size}
            />
          ))}
        </View>
      </SettingsDisclosureRow>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3] },
  row: { padding: theme.spacing[4], gap: theme.spacing[2] },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
