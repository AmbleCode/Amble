// The Relay server sheet: Amble's relay or your own. Ported from getpaseo/paseo (Apache-2.0,
// github.com/getpaseo/paseo, packages/app/src/devices/access/internal/relay-server-sheet.tsx,
// pull request 15256). Modified by Amble Contributors.
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { DaemonRelayStatus } from "@getpaseo/protocol/messages";
import { AppearanceText as Text } from "@/appearance/text";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { applyRelayChange } from "./relay-change";
import {
  canChooseDefaultRelay,
  evaluateRelayServerForm,
  openRelayServerDraft,
  type RelayServerChange,
  type RelayServerChoice,
} from "./relay-server-form";

const FLEX_ONE_STYLE = { flex: 1 } as const;
const SNAP_POINTS: string[] = ["72%", "92%"];
const ADDRESS_EXAMPLE = "wss://relay.example.com";

export function RelayServerSheet({
  client,
  relay,
  onClose,
}: {
  client: DaemonClient;
  relay: DaemonRelayStatus;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  // What was typed stays put while the row keeps reading the host's status.
  const [initial] = useState(() => openRelayServerDraft(relay));
  const [draft, setDraft] = useState(initial);
  const form = evaluateRelayServerForm(relay, draft);

  const save = useMutation({
    mutationFn: (change: RelayServerChange) =>
      applyRelayChange({
        client,
        change,
        copy: {
          title: t("devices.relay.moveTitle"),
          confirmLabel: t("devices.relay.moveAction"),
          note: form.movesPublicAddress ? t("devices.relay.moveMessage") : undefined,
        },
        t,
      }),
    onSuccess: (applied) => {
      if (applied) onClose();
    },
  });
  const { mutate, isPending } = save;
  const { change } = form;
  const submit = useCallback(() => {
    if (change && !isPending) mutate(change);
  }, [change, isPending, mutate]);

  const setChoice = useCallback(
    (choice: RelayServerChoice) => setDraft((current) => ({ ...current, choice })),
    [],
  );
  const setAddress = useCallback(
    (address: string) => setDraft((current) => ({ ...current, address })),
    [],
  );
  const setSeparatePublic = useCallback(
    (separatePublic: boolean) => setDraft((current) => ({ ...current, separatePublic })),
    [],
  );
  const setPublicAddress = useCallback(
    (publicAddress: string) => setDraft((current) => ({ ...current, publicAddress })),
    [],
  );

  const header = useMemo<SheetHeader>(() => ({ title: t("devices.relay.server.title") }), [t]);
  const defaultAllowed = canChooseDefaultRelay(relay);
  const choices = useMemo(
    () => [
      {
        value: "default" as const,
        label: t("devices.relay.server.default"),
        disabled: !defaultAllowed,
        testID: "relay-server-default",
      },
      {
        value: "custom" as const,
        label: t("devices.relay.server.custom"),
        testID: "relay-server-custom",
      },
    ],
    [defaultAllowed, t],
  );
  const setBy = (source: string | undefined) =>
    source ? t("devices.relay.setBy", { source }) : undefined;

  return (
    <AdaptiveModalSheet
      header={header}
      visible
      onClose={onClose}
      snapPoints={SNAP_POINTS}
      desktopMaxWidth={440}
      testID="relay-server-sheet"
    >
      <View style={styles.form}>
        <SegmentedControl options={choices} value={draft.choice} onValueChange={setChoice} fill />
        {draft.choice === "default" ? (
          <Text style={styles.hint}>{t("devices.relay.server.defaultHint")}</Text>
        ) : (
          <>
            <Field
              label={t("devices.relay.server.address")}
              hint={setBy(relay.endpointLockedBySource)}
              error={draft.address.trim() ? form.addressError : null}
              testID="relay-server-address"
            >
              <FormTextInput
                initialValue={initial.address}
                onChangeText={setAddress}
                onSubmitEditing={submit}
                placeholder={ADDRESS_EXAMPLE}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!relay.endpointLockedBySource && !isPending}
                testID="relay-server-address-input"
              />
            </Field>
            {form.preview ? (
              <Text style={styles.hint}>
                {t("devices.relay.server.preview", { url: form.preview.url })}
              </Text>
            ) : null}
            {form.preview && !form.preview.useTls ? (
              <Alert size="sm" variant="warning" description={t("devices.relay.server.noTls")} />
            ) : null}
            <View style={styles.separateRow}>
              <Text style={styles.separateLabel}>{t("devices.relay.server.separate")}</Text>
              <Switch
                value={draft.separatePublic}
                onValueChange={setSeparatePublic}
                disabled={Boolean(relay.publicEndpointLockedBySource) || isPending}
                accessibilityLabel={t("devices.relay.server.separate")}
                testID="relay-server-separate"
              />
            </View>
            {draft.separatePublic ? (
              <Field
                label={t("devices.relay.server.publicAddress")}
                hint={setBy(relay.publicEndpointLockedBySource)}
                error={form.publicAddressError}
                testID="relay-server-public-address"
              >
                <FormTextInput
                  initialValue={draft.publicAddress}
                  onChangeText={setPublicAddress}
                  onSubmitEditing={submit}
                  placeholder={ADDRESS_EXAMPLE}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!relay.publicEndpointLockedBySource && !isPending}
                  testID="relay-server-public-address-input"
                />
              </Field>
            ) : null}
          </>
        )}
        {save.error ? <Alert size="sm" variant="error" description={save.error.message} /> : null}
        <View style={styles.actions}>
          <Button variant="secondary" style={FLEX_ONE_STYLE} onPress={onClose} disabled={isPending}>
            {t("common.actions.cancel")}
          </Button>
          <Button
            variant="default"
            style={FLEX_ONE_STYLE}
            loading={isPending}
            disabled={!change || isPending}
            onPress={submit}
            testID="relay-server-save"
          >
            {t("common.actions.save")}
          </Button>
        </View>
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  form: {
    gap: theme.spacing[4],
  },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  separateRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  separateLabel: {
    flex: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  actions: {
    flexDirection: "row",
    gap: theme.spacing[3],
  },
}));
