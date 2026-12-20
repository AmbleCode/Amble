import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { AgentPermissionResponse } from "@getpaseo/protocol/agent-types";
import { Button } from "@/components/ui/button";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { Switch } from "@/components/ui/switch";
import { EditingTextInput } from "@/components/ui/text-input";
import {
  buildCheckoutDismiss,
  buildNewAddressResponse,
  buildNewCardResponse,
  buildSavedAddressResponse,
  buildSavedCardResponse,
  type CheckoutVaultPrompt,
} from "./checkout-vault";

export interface CheckoutVaultCardProps {
  prompt: CheckoutVaultPrompt;
  disabled: boolean;
  feedback: string | null;
  onRespond: (response: AgentPermissionResponse) => void;
}

function formatUsd(amount: number): string {
  return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
}

function ChoiceRow({
  label,
  detail,
  selected,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  detail: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      onPress={onPress}
      disabled={disabled}
      style={[styles.choice, selected ? styles.choiceSelected : null]}
      testID={testID}
    >
      <View style={styles.choiceText}>
        <Text style={styles.choiceLabel}>{label}</Text>
        <Text style={styles.choiceDetail}>{detail}</Text>
      </View>
      <Text style={styles.choiceMark}>{selected ? "●" : "○"}</Text>
    </Pressable>
  );
}

function CardForm({
  prompt,
  disabled,
  onRespond,
}: {
  prompt: CheckoutVaultPrompt;
  disabled: boolean;
  onRespond: (response: AgentPermissionResponse) => void;
}) {
  const { t } = useTranslation();
  const [selectedId, setSelectedId] = useState(prompt.savedCards[0]?.id ?? "new");
  const [cvv, setCvv] = useState("");
  const [number, setNumber] = useState("");
  const [holder, setHolder] = useState("");
  const [expMonth, setExpMonth] = useState("");
  const [expYear, setExpYear] = useState("");
  const [label, setLabel] = useState("");
  const [save, setSave] = useState(false);
  const saved = prompt.savedCards.find((card) => card.id === selectedId);
  const response = useMemo(() => {
    if (saved) return buildSavedCardResponse({ cardId: saved.id, cvv });
    if (selectedId !== "new") return null;
    return buildNewCardResponse({ number, holder, expMonth, expYear, cvv, label, save });
  }, [cvv, expMonth, expYear, holder, label, number, save, saved, selectedId]);
  const submit = useCallback(() => {
    if (disabled || !response) return;
    onRespond(response);
  }, [disabled, onRespond, response]);
  return (
    <>
      {prompt.savedCards.length > 0 ? (
        <View style={styles.choices}>
          {prompt.savedCards.map((card) => (
            <ChoiceRow
              key={card.id}
              label={`${card.brand} •••• ${card.last4}`}
              detail={`${card.holder} · ${String(card.expMonth).padStart(2, "0")}/${card.expYear}`}
              selected={selectedId === card.id}
              disabled={disabled}
              onPress={() => setSelectedId(card.id)}
              testID={`checkout-card-choice-${card.id}`}
            />
          ))}
          <ChoiceRow
            label={t("checkoutVault.newCard", { defaultValue: "Use a new card" })}
            detail={t("checkoutVault.newCardDetail", {
              defaultValue: "Nothing is saved unless you choose to save it.",
            })}
            selected={selectedId === "new"}
            disabled={disabled}
            onPress={() => setSelectedId("new")}
            testID="checkout-card-choice-new"
          />
        </View>
      ) : null}
      {saved ? (
        <EditingTextInput
          accessibilityLabel={t("checkoutVault.cvv", { defaultValue: "Security code (CVV)" })}
          testID="checkout-card-cvv"
          placeholder={t("checkoutVault.cvv", { defaultValue: "Security code (CVV)" })}
          onChangeText={setCvv}
          keyboardType="number-pad"
          secureTextEntry
          autoComplete="off"
          maxLength={4}
          editable={!disabled}
          style={styles.input}
        />
      ) : (
        <>
          <EditingTextInput
            accessibilityLabel={t("checkoutVault.cardNumber", { defaultValue: "Card number" })}
            testID="checkout-card-number"
            placeholder={t("checkoutVault.cardNumber", { defaultValue: "Card number" })}
            onChangeText={setNumber}
            keyboardType="number-pad"
            autoComplete="cc-number"
            maxLength={23}
            editable={!disabled}
            style={styles.input}
          />
          <EditingTextInput
            accessibilityLabel={t("checkoutVault.cardHolder", { defaultValue: "Name on card" })}
            testID="checkout-card-holder"
            placeholder={t("checkoutVault.cardHolder", { defaultValue: "Name on card" })}
            onChangeText={setHolder}
            autoCapitalize="words"
            autoComplete="cc-name"
            maxLength={120}
            editable={!disabled}
            style={styles.input}
          />
          <View style={styles.row}>
            <EditingTextInput
              accessibilityLabel={t("checkoutVault.expMonth", {
                defaultValue: "Expiry month (MM)",
              })}
              testID="checkout-card-exp-month"
              placeholder={t("checkoutVault.expMonth", { defaultValue: "MM" })}
              onChangeText={setExpMonth}
              keyboardType="number-pad"
              autoComplete="cc-exp-month"
              maxLength={2}
              editable={!disabled}
              style={[styles.input, styles.rowInput]}
            />
            <EditingTextInput
              accessibilityLabel={t("checkoutVault.expYear", {
                defaultValue: "Expiry year (YYYY)",
              })}
              testID="checkout-card-exp-year"
              placeholder={t("checkoutVault.expYear", { defaultValue: "YYYY" })}
              onChangeText={setExpYear}
              keyboardType="number-pad"
              autoComplete="cc-exp-year"
              maxLength={4}
              editable={!disabled}
              style={[styles.input, styles.rowInput]}
            />
            <EditingTextInput
              accessibilityLabel={t("checkoutVault.cvv", { defaultValue: "Security code (CVV)" })}
              testID="checkout-card-cvv"
              placeholder={t("checkoutVault.cvv", { defaultValue: "CVV" })}
              onChangeText={setCvv}
              keyboardType="number-pad"
              secureTextEntry
              autoComplete="off"
              maxLength={4}
              editable={!disabled}
              style={[styles.input, styles.rowInput]}
            />
          </View>
          <EditingTextInput
            accessibilityLabel={t("checkoutVault.cardLabel", { defaultValue: "Label (optional)" })}
            testID="checkout-card-label"
            placeholder={t("checkoutVault.cardLabel", { defaultValue: "Label (optional)" })}
            onChangeText={setLabel}
            maxLength={80}
            editable={!disabled}
            style={styles.input}
          />
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>
              {t("checkoutVault.saveCard", { defaultValue: "Save this card for future checkouts" })}
            </Text>
            <Switch
              value={save}
              onValueChange={setSave}
              disabled={disabled}
              accessibilityLabel={t("checkoutVault.saveCard", {
                defaultValue: "Save this card for future checkouts",
              })}
              testID="checkout-card-save"
            />
          </View>
        </>
      )}
      <Button
        variant="default"
        testID="checkout-card-submit"
        disabled={disabled || !response}
        onPress={submit}
      >
        {t("checkoutVault.fill", { defaultValue: "Fill checkout" })}
      </Button>
    </>
  );
}

function AddressForm({
  prompt,
  disabled,
  onRespond,
}: {
  prompt: CheckoutVaultPrompt;
  disabled: boolean;
  onRespond: (response: AgentPermissionResponse) => void;
}) {
  const { t } = useTranslation();
  const [selectedId, setSelectedId] = useState(prompt.savedAddresses[0]?.id ?? "new");
  const [name, setName] = useState("");
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [city, setCity] = useState("");
  const [region, setRegion] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [country, setCountry] = useState("");
  const [phone, setPhone] = useState("");
  const [label, setLabel] = useState("");
  const [save, setSave] = useState(false);
  const saved = prompt.savedAddresses.find((address) => address.id === selectedId);
  const response = useMemo(() => {
    if (saved) return buildSavedAddressResponse({ addressId: saved.id });
    if (selectedId !== "new") return null;
    return buildNewAddressResponse({
      name,
      line1,
      line2,
      city,
      region,
      postalCode,
      country,
      phone,
      label,
      save,
    });
  }, [
    city,
    country,
    label,
    line1,
    line2,
    name,
    phone,
    postalCode,
    region,
    save,
    saved,
    selectedId,
  ]);
  const submit = useCallback(() => {
    if (disabled || !response) return;
    onRespond(response);
  }, [disabled, onRespond, response]);
  return (
    <>
      {prompt.savedAddresses.length > 0 ? (
        <View style={styles.choices}>
          {prompt.savedAddresses.map((address) => (
            <ChoiceRow
              key={address.id}
              label={address.label}
              detail={`${address.line1}${address.line2 ? `, ${address.line2}` : ""}, ${address.city}${address.region ? `, ${address.region}` : ""} ${address.postalCode}, ${address.country}`}
              selected={selectedId === address.id}
              disabled={disabled}
              onPress={() => setSelectedId(address.id)}
              testID={`checkout-address-choice-${address.id}`}
            />
          ))}
          <ChoiceRow
            label={t("checkoutVault.newAddress", { defaultValue: "Use a new address" })}
            detail={t("checkoutVault.newAddressDetail", {
              defaultValue: "Nothing is saved unless you choose to save it.",
            })}
            selected={selectedId === "new"}
            disabled={disabled}
            onPress={() => setSelectedId("new")}
            testID="checkout-address-choice-new"
          />
        </View>
      ) : null}
      {saved ? null : (
        <>
          <EditingTextInput
            accessibilityLabel={t("checkoutVault.addressName", { defaultValue: "Full name" })}
            testID="checkout-address-name"
            placeholder={t("checkoutVault.addressName", { defaultValue: "Full name" })}
            onChangeText={setName}
            autoComplete="name"
            maxLength={120}
            editable={!disabled}
            style={styles.input}
          />
          <EditingTextInput
            accessibilityLabel={t("checkoutVault.addressLine1", { defaultValue: "Address line 1" })}
            testID="checkout-address-line1"
            placeholder={t("checkoutVault.addressLine1", { defaultValue: "Address line 1" })}
            onChangeText={setLine1}
            autoComplete="address-line1"
            maxLength={200}
            editable={!disabled}
            style={styles.input}
          />
          <EditingTextInput
            accessibilityLabel={t("checkoutVault.addressLine2", {
              defaultValue: "Address line 2 (optional)",
            })}
            testID="checkout-address-line2"
            placeholder={t("checkoutVault.addressLine2", {
              defaultValue: "Address line 2 (optional)",
            })}
            onChangeText={setLine2}
            autoComplete="address-line2"
            maxLength={200}
            editable={!disabled}
            style={styles.input}
          />
          <View style={styles.row}>
            <EditingTextInput
              accessibilityLabel={t("checkoutVault.addressCity", { defaultValue: "City" })}
              testID="checkout-address-city"
              placeholder={t("checkoutVault.addressCity", { defaultValue: "City" })}
              onChangeText={setCity}
              autoComplete="postal-address-locality"
              maxLength={120}
              editable={!disabled}
              style={[styles.input, styles.rowInput]}
            />
            <EditingTextInput
              accessibilityLabel={t("checkoutVault.addressRegion", {
                defaultValue: "State / Province (optional)",
              })}
              testID="checkout-address-region"
              placeholder={t("checkoutVault.addressRegion", { defaultValue: "State / Region" })}
              onChangeText={setRegion}
              autoComplete="postal-address-region"
              maxLength={120}
              editable={!disabled}
              style={[styles.input, styles.rowInput]}
            />
          </View>
          <View style={styles.row}>
            <EditingTextInput
              accessibilityLabel={t("checkoutVault.addressPostal", { defaultValue: "Postal code" })}
              testID="checkout-address-postal"
              placeholder={t("checkoutVault.addressPostal", { defaultValue: "Postal code" })}
              onChangeText={setPostalCode}
              autoComplete="postal-code"
              maxLength={32}
              editable={!disabled}
              style={[styles.input, styles.rowInput]}
            />
            <EditingTextInput
              accessibilityLabel={t("checkoutVault.addressCountry", { defaultValue: "Country" })}
              testID="checkout-address-country"
              placeholder={t("checkoutVault.addressCountry", { defaultValue: "Country" })}
              onChangeText={setCountry}
              autoComplete="country"
              maxLength={120}
              editable={!disabled}
              style={[styles.input, styles.rowInput]}
            />
          </View>
          <EditingTextInput
            accessibilityLabel={t("checkoutVault.addressPhone", {
              defaultValue: "Phone (optional)",
            })}
            testID="checkout-address-phone"
            placeholder={t("checkoutVault.addressPhone", { defaultValue: "Phone (optional)" })}
            onChangeText={setPhone}
            autoComplete="tel"
            maxLength={40}
            editable={!disabled}
            style={styles.input}
          />
          <EditingTextInput
            accessibilityLabel={t("checkoutVault.addressLabel", {
              defaultValue: "Label (optional)",
            })}
            testID="checkout-address-label"
            placeholder={t("checkoutVault.addressLabel", { defaultValue: "Label (optional)" })}
            onChangeText={setLabel}
            maxLength={80}
            editable={!disabled}
            style={styles.input}
          />
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>
              {t("checkoutVault.saveAddress", {
                defaultValue: "Save this address for future checkouts",
              })}
            </Text>
            <Switch
              value={save}
              onValueChange={setSave}
              disabled={disabled}
              accessibilityLabel={t("checkoutVault.saveAddress", {
                defaultValue: "Save this address for future checkouts",
              })}
              testID="checkout-address-save"
            />
          </View>
        </>
      )}
      <Button
        variant="default"
        testID="checkout-address-submit"
        disabled={disabled || !response}
        onPress={submit}
      >
        {t("checkoutVault.fill", { defaultValue: "Fill checkout" })}
      </Button>
    </>
  );
}

export function CheckoutVaultCard({
  prompt,
  disabled,
  feedback,
  onRespond,
}: CheckoutVaultCardProps) {
  const { t } = useTranslation();
  const [reasonLine] = useState(() => {
    const parts = [
      prompt.merchant,
      typeof prompt.amountUsd === "number" ? formatUsd(prompt.amountUsd) : null,
    ]
      .filter(Boolean)
      .join(" · ");
    return parts;
  });
  const dismiss = useCallback(() => {
    if (disabled) return;
    onRespond(buildCheckoutDismiss());
  }, [disabled, onRespond]);
  return (
    <View style={styles.container} testID="checkout-vault-card">
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>
            {prompt.kind === "card"
              ? t("checkoutVault.cardTitle", {
                  defaultValue: "Use a card on {{host}}?",
                  host: prompt.host,
                })
              : t("checkoutVault.addressTitle", {
                  defaultValue: "Fill an address on {{host}}?",
                  host: prompt.host,
                })}
          </Text>
          {prompt.reason ? <Text style={styles.subtitle}>{prompt.reason}</Text> : null}
          {reasonLine ? (
            <Text style={styles.subtitle} testID="checkout-vault-purchase">
              {reasonLine}
            </Text>
          ) : null}
        </View>
      </View>
      {prompt.kind === "card" ? (
        <CardForm prompt={prompt} disabled={disabled} onRespond={onRespond} />
      ) : (
        <AddressForm prompt={prompt} disabled={disabled} onRespond={onRespond} />
      )}
      {prompt.notice ? <Text style={styles.notice}>{prompt.notice}</Text> : null}
      <Button variant="ghost" testID="checkout-vault-dismiss" disabled={disabled} onPress={dismiss}>
        {t("checkoutVault.dismiss", { defaultValue: "Dismiss" })}
      </Button>
      {feedback ? (
        <Text accessibilityRole="alert" style={styles.notice}>
          {feedback}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    marginVertical: theme.spacing[3],
    padding: theme.spacing[3],
    borderRadius: theme.spacing[2],
    borderWidth: 1,
    gap: theme.spacing[2],
    backgroundColor: theme.colors.surface1,
    borderColor: theme.colors.border,
  },
  header: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[2] },
  headerText: { flex: 1, gap: theme.spacing[1] },
  title: { fontSize: theme.fontSize.base, lineHeight: 22, color: theme.colors.foreground },
  subtitle: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  notice: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  input: {
    borderRadius: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    backgroundColor: theme.colors.surface2,
    color: theme.colors.foreground,
  },
  row: { flexDirection: "row", gap: theme.spacing[2] },
  rowInput: { flex: 1 },
  choices: { gap: theme.spacing[1] },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[2],
    borderRadius: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  choiceSelected: { borderColor: theme.colors.accent },
  choiceText: { flex: 1, gap: 2 },
  choiceLabel: { fontSize: theme.fontSize.sm, color: theme.colors.foreground },
  choiceDetail: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  choiceMark: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  switchRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  switchLabel: { flex: 1, fontSize: theme.fontSize.sm, color: theme.colors.foreground },
}));
