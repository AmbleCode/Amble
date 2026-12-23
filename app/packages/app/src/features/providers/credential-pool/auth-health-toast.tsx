// Tells the person when a signed-in account stops working, with one click to refresh it.
// Based on Hermes Agent apps/desktop/src/store/provider-auth-health.ts at 7c55a190c (MIT,
// Copyright (c) 2025 Nous Research); the notice is a toast, and Refresh asks the computer to
// renew that sign-in. The pool settings are the place to sign in again when a refresh cannot.
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { Button } from "@/components/ui/button";
import { useOptionalToast } from "@/contexts/toast-api-context";
import {
  applyAuthHealthChange,
  EMPTY_AUTH_HEALTH,
  type AuthHealthChange,
  type AuthHealthState,
} from "./auth-health";

function AuthHealthToast({
  change,
  onRefresh,
}: {
  change: AuthHealthChange;
  onRefresh: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(() => {
    setBusy(true);
    void onRefresh().finally(() => setBusy(false));
  }, [onRefresh]);
  return (
    <View style={styles.row} testID="provider-auth-health-toast">
      <Text style={styles.message} numberOfLines={2}>
        {change.label} · {t("credentialPool.status.needsSignIn")}
      </Text>
      <Button size="sm" loading={busy} onPress={refresh} testID="provider-auth-health-refresh">
        {t("credentialPool.menu.refresh")}
      </Button>
    </View>
  );
}

/** Mount once per connected computer. Quiet unless a sign-in goes stale. */
export function useProviderAuthHealthToasts(client: DaemonClient, enabled: boolean): void {
  const toast = useOptionalToast();
  const state = useRef<AuthHealthState>(EMPTY_AUTH_HEALTH);
  useEffect(() => {
    if (!enabled || !toast) return;
    const feed = client.observeEvents(["provider.auth.changed"]);
    const unsubscribe = feed.subscribe({
      snapshot: () => {},
      update: (message) => {
        if (message.type !== "provider.auth.changed") return;
        const change = message.payload;
        const applied = applyAuthHealthChange(state.current, change);
        state.current = applied.state;
        if (!applied.announce) return;
        const dismiss = toast.show(
          <AuthHealthToast
            change={change}
            onRefresh={async () => {
              try {
                const response = await client.providerPool({
                  operation: "refresh",
                  provider: change.provider,
                  id: change.entryId,
                });
                if (response.diagnostic) toast.error(response.diagnostic);
                else dismiss();
              } catch (error) {
                toast.error(error instanceof Error ? error.message : String(error));
              }
            }}
          />,
          { variant: "warning", layout: "action", durationMs: null },
        );
      },
    });
    return () => {
      unsubscribe();
      void feed.release().catch(() => {});
    };
  }, [client, enabled, toast]);
}

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  message: { flexShrink: 1, color: theme.colors.foreground, fontSize: theme.fontSize.base },
}));
