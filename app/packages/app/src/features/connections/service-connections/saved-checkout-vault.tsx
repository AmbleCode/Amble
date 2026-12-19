import { useCallback, useState } from "react";
import { Text } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { confirmDialog } from "@/utils/confirm-dialog";

type VaultData = {
  cards: Array<{
    id: string;
    label: string;
    brand: string;
    holder: string;
    last4: string;
    expMonth: number;
    expYear: number;
  }>;
  addresses: Array<{
    id: string;
    label: string;
    name: string;
    line1: string;
    line2?: string;
    city: string;
    region?: string;
    postalCode: string;
    country: string;
  }>;
};

function vaultQueryKey(serverId: string) {
  return ["checkout-vault", serverId] as const;
}

/** Saved checkout cards (last 4 only) and delivery addresses for Settings. No CVV is ever stored. */
export function SavedCheckoutVault({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const visible = usePanelVisible();
  const client = useHostRuntimeClient(serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "checkoutVault");
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const query = useFetchQuery({
    queryKey: vaultQueryKey(serverId),
    enabled: Boolean(visible && client && isConnected && supported),
    dataShape: "value",
    staleTimeMs: 10_000,
    queryFn: async () => {
      if (!client) throw new Error(t("workspace.terminal.hostDisconnected"));
      const result = await client.listCheckoutVault();
      return { cards: result.cards, addresses: result.addresses };
    },
  });
  const forget = useCallback(
    async (kind: "card" | "address", id: string, label: string) => {
      if (!client) return;
      const confirmed = await confirmDialog({
        title: t("checkoutVault.forget.title", {
          defaultValue: "Forget {{label}}?",
          label,
        }),
        message: t("checkoutVault.forget.message", {
          defaultValue: "Agents will ask you for these details again next time they check out.",
        }),
        confirmLabel: t("checkoutVault.forget.confirm", { defaultValue: "Forget" }),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      });
      if (!confirmed) return;
      setFailed(false);
      try {
        const result = await client.forgetCheckoutVaultItem({ kind, id });
        queryClient.setQueryData(vaultQueryKey(serverId), {
          cards: result.cards,
          addresses: result.addresses,
        });
      } catch {
        setFailed(true);
      }
    },
    [client, queryClient, serverId, t],
  );
  const data = query.data as VaultData | undefined;
  const cards = data?.cards ?? [];
  const addresses = data?.addresses ?? [];
  if (!supported || (cards.length === 0 && addresses.length === 0 && !failed)) return null;
  return (
    <SettingsSection
      title={t("checkoutVault.saved.title", { defaultValue: "Saved cards and addresses" })}
      testID="saved-checkout-vault"
    >
      <SettingsCard>
        {cards.map((card) => (
          <SettingsRow
            key={card.id}
            label={card.label}
            hint={`${card.brand} •••• ${card.last4} · ${card.holder} · ${String(card.expMonth).padStart(2, "0")}/${card.expYear}`}
            testID={`saved-card-${card.last4}`}
          >
            <Button
              variant="outline"
              onPress={() =>
                void forget("card", card.id, `${card.brand} ending ${card.last4}`)
              }
            >
              {t("checkoutVault.forget.confirm", { defaultValue: "Forget" })}
            </Button>
          </SettingsRow>
        ))}
        {addresses.map((address) => (
          <SettingsRow
            key={address.id}
            label={address.label}
            hint={`${address.line1}${address.line2 ? `, ${address.line2}` : ""}, ${address.city}${address.region ? `, ${address.region}` : ""} ${address.postalCode}, ${address.country}`}
            testID={`saved-address-${address.id}`}
          >
            <Button
              variant="outline"
              onPress={() => void forget("address", address.id, address.label)}
            >
              {t("checkoutVault.forget.confirm", { defaultValue: "Forget" })}
            </Button>
          </SettingsRow>
        ))}
      </SettingsCard>
      {failed ? (
        <Text accessibilityRole="alert">
          {t("checkoutVault.forget.failed", {
            defaultValue: "Could not forget that saved detail. Try again.",
          })}
        </Text>
      ) : null}
    </SettingsSection>
  );
}
