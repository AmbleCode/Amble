import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import {
  SelectField,
  type SelectFieldDisplay,
  type SelectFieldOption,
} from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { useIsCompactFormFactor } from "@/constants/layout";
import { requiredConfirmations, validateNewEntry } from "./routing-model";
import type { AmbleRoutingEntry, RoutingConnectionOption } from "./types";

export interface AddModelFormProps {
  entries: AmbleRoutingEntry[];
  catalog: RoutingConnectionOption[];
  onAdd: (entry: Omit<AmbleRoutingEntry, "id">, options?: { allowService?: boolean }) => boolean;
  onClose: () => void;
  onOpenConnections?: () => void;
}

const NO_CONFIRMATIONS = { newService: false, secondEntryOfService: false } as const;

function Confirmations({
  service,
  newService,
  secondEntryOfService,
  separate,
  onSeparateChange,
}: {
  service: string;
  newService: boolean;
  secondEntryOfService: boolean;
  separate: boolean;
  onSeparateChange: (value: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {newService ? (
        <Text style={styles.note} testID="amble-routing-new-service-note">
          {t("ambleRouting.disclosure.newServiceNote", { service })}
        </Text>
      ) : null}
      {secondEntryOfService ? (
        <View style={styles.acknowledge}>
          <View style={styles.acknowledgeText}>
            <Text style={styles.acknowledgeTitle}>
              {t("ambleRouting.disclosure.separateAccounts")}
            </Text>
          </View>
          <Switch
            value={separate}
            onValueChange={onSeparateChange}
            accessibilityLabel={t("ambleRouting.disclosure.separateAccounts")}
            testID="amble-routing-separate-accounts"
          />
        </View>
      ) : null}
    </>
  );
}

/**
 * Picks one saved key or login and one of its models. The form owns its draft; the catalog and
 * list can refresh underneath without clearing it. Selected labels are captured at selection time.
 */
export function AddModelForm({
  entries,
  catalog,
  onAdd,
  onClose,
  onOpenConnections,
}: AddModelFormProps) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const [connectionId, setConnectionId] = useState<string | null>(null);
  const [connectionDisplay, setConnectionDisplay] = useState<SelectFieldDisplay | null>(null);
  const [modelId, setModelId] = useState<string | null>(null);
  const [modelDisplay, setModelDisplay] = useState<SelectFieldDisplay | null>(null);
  const [separate, setSeparate] = useState(false);
  const [attempted, setAttempted] = useState(false);

  const connection = catalog.find((item) => item.id === connectionId) ?? null;
  const connectionOptions = useMemo<SelectFieldOption<string>[]>(
    () =>
      catalog.map((item) => ({
        id: item.id,
        value: item.id,
        label: item.label,
        description: item.serviceLabel,
        testID: `amble-routing-connection-option-${item.id}`,
      })),
    [catalog],
  );
  const modelOptions = useMemo<SelectFieldOption<string>[]>(
    () =>
      (connection?.models ?? []).map((model) => ({
        id: model.id,
        value: model.id,
        label: model.label,
        testID: `amble-routing-model-option-${model.id}`,
      })),
    [connection],
  );

  const { newService, secondEntryOfService } = connection
    ? requiredConfirmations(entries, catalog, connection)
    : NO_CONFIRMATIONS;
  const validation = validateNewEntry(entries, catalog, connectionId, modelId);
  const needsSeparate = secondEntryOfService && !separate;
  const canSubmit = validation.ok && !needsSeparate;
  const showValidation = attempted && !validation.ok;

  const pickConnection = useCallback((value: string, display: SelectFieldDisplay) => {
    setConnectionId(value);
    setConnectionDisplay(display);
    setModelId(null);
    setModelDisplay(null);
    setSeparate(false);
    setAttempted(false);
  }, []);
  const pickModel = useCallback((value: string, display: SelectFieldDisplay) => {
    setModelId(value);
    setModelDisplay(display);
    setAttempted(false);
  }, []);
  const submit = useCallback(() => {
    setAttempted(true);
    if (!canSubmit || !connectionId) return;
    const entry = {
      providerId: connectionId,
      ...(modelId ? { modelId } : {}),
      ...(secondEntryOfService ? { separateAccount: true } : {}),
    };
    // Choosing "Allow switching" on a new service is the owner's consent to send it the history.
    if (onAdd(entry, { allowService: newService })) onClose();
  }, [canSubmit, connectionId, modelId, newService, onAdd, onClose, secondEntryOfService]);

  if (catalog.length === 0) {
    return (
      <View style={styles.form} testID="amble-routing-add-form">
        <Text style={styles.note}>{t("ambleRouting.add.noConnections")}</Text>
        <View style={styles.buttons}>
          {onOpenConnections ? (
            <Button size="sm" variant="secondary" onPress={onOpenConnections}>
              {t("ambleRouting.add.openConnections")}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onPress={onClose}>
            {t("ambleRouting.add.cancel")}
          </Button>
        </View>
      </View>
    );
  }

  const service = connection?.serviceLabel ?? "";
  const submitLabel = newService
    ? t("ambleRouting.add.allowNewService", { service })
    : t("ambleRouting.add.submit");
  const validationMessage =
    showValidation && !validation.ok ? t(`ambleRouting.add.validation.${validation.reason}`) : null;

  return (
    <View style={styles.form} testID="amble-routing-add-form">
      <Text style={styles.title} accessibilityRole="header">
        {t("ambleRouting.add.title")}
      </Text>
      <SelectField
        label={t("ambleRouting.add.connection")}
        value={connectionId}
        selectedDisplay={connectionDisplay}
        options={connectionOptions}
        onChange={pickConnection}
        placeholder={t("ambleRouting.add.connectionPlaceholder")}
        emptyText={t("ambleRouting.add.noConnections")}
        searchable
        size={size}
        testID="amble-routing-connection"
        triggerTestID="amble-routing-connection-trigger"
      />
      <SelectField
        label={t("ambleRouting.add.model")}
        value={modelId}
        selectedDisplay={modelDisplay}
        options={modelOptions}
        onChange={pickModel}
        placeholder={t("ambleRouting.add.modelPlaceholder")}
        emptyText={t("ambleRouting.add.noModels")}
        disabled={!connection}
        searchable
        size={size}
        testID="amble-routing-model"
        triggerTestID="amble-routing-model-trigger"
      />
      <Confirmations
        service={service}
        newService={newService}
        secondEntryOfService={secondEntryOfService}
        separate={separate}
        onSeparateChange={setSeparate}
      />
      {validationMessage ? (
        <Text style={styles.error} accessibilityRole="alert" testID="amble-routing-add-error">
          {validationMessage}
        </Text>
      ) : null}
      <View style={styles.buttons}>
        <Button
          size="sm"
          variant="default"
          onPress={submit}
          disabled={needsSeparate}
          testID="amble-routing-add-submit"
        >
          {submitLabel}
        </Button>
        <Button size="sm" variant="ghost" onPress={onClose} testID="amble-routing-add-cancel">
          {newService ? t("ambleRouting.add.notNow") : t("ambleRouting.add.cancel")}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  form: {
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  acknowledge: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  acknowledgeText: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  acknowledgeTitle: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
  buttons: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
}));
