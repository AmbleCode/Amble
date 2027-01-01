import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { BotComputerSignIns } from "@getpaseo/protocol/bot-computer";
import { Button } from "@/components/ui/button";
import { ScrollView } from "@/components/ui/scroll-view";
import { confirmDialog } from "@/utils/confirm-dialog";
import { styles } from "../styles";

// The list with a confirmed Sign out per site is adapted from CopilotKit/OpenBot's signed-in sites,
// MIT; see legal/third-party-notices.txt.

/** Lists the granted browser's signed-in sites. Loads when opened; signing out asks first. */
export function BrowserSignInsSection({
  request,
}: {
  /** Null lists; a site signs out of it and lists again. */
  request(site: string | null): Promise<BotComputerSignIns>;
}) {
  const { t } = useTranslation();
  const [sites, setSites] = useState<string[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);
  const run = useCallback(
    async (site: string | null) => {
      const turn = ++latest.current;
      setBusy(true);
      setFailure(null);
      try {
        const next = await request(site);
        if (latest.current === turn) setSites(next.sites);
      } catch (error) {
        if (latest.current === turn)
          setFailure(error instanceof Error ? error.message : "BOT_COMPUTER_UNAVAILABLE");
      } finally {
        if (latest.current === turn) setBusy(false);
      }
    },
    [request],
  );
  useEffect(() => {
    void run(null);
    return () => {
      latest.current += 1;
    };
  }, [run]);
  const signOut = useCallback(
    async (site: string) => {
      const confirmed = await confirmDialog({
        title: t("botsSignIns.confirmTitle", { site }),
        message: t("botsSignIns.confirmMessage"),
        confirmLabel: t("botsSignIns.signOut"),
        cancelLabel: t("botsSignIns.cancel"),
        destructive: true,
      });
      if (confirmed) await run(site);
    },
    [run, t],
  );
  const refresh = useCallback(() => {
    void run(null);
  }, [run]);
  return (
    <View style={styles.section}>
      {failure ? (
        <Text style={styles.error} accessibilityRole="alert">
          {t("botsSignIns.failed", { code: failure })}
        </Text>
      ) : null}
      {sites?.length === 0 ? <Text style={styles.muted}>{t("botsSignIns.empty")}</Text> : null}
      {sites?.length ? (
        <ScrollView style={listStyle} nestedScrollEnabled testID="bot-browser-sign-ins">
          <View style={styles.section}>
            {sites.map((site) => (
              <SiteRow key={site} site={site} disabled={busy} onSignOut={signOut} />
            ))}
          </View>
        </ScrollView>
      ) : null}
      <Button variant="outline" size="sm" disabled={busy} onPress={refresh}>
        {busy ? t("botsSignIns.loading") : t("botsSignIns.refresh")}
      </Button>
    </View>
  );
}

const listStyle = { maxHeight: 280, flexGrow: 0, minHeight: 0 } as const;

function SiteRow({
  site,
  disabled,
  onSignOut,
}: {
  site: string;
  disabled: boolean;
  onSignOut(site: string): Promise<void>;
}) {
  const { t } = useTranslation();
  const press = useCallback(() => {
    void onSignOut(site);
  }, [onSignOut, site]);
  return (
    <View style={styles.between}>
      <Text style={styles.text} numberOfLines={1}>
        {site}
      </Text>
      <Button
        variant="outline"
        size="sm"
        disabled={disabled}
        onPress={press}
        accessibilityLabel={t("botsSignIns.signOutOf", { site })}
      >
        {t("botsSignIns.signOut")}
      </Button>
    </View>
  );
}
