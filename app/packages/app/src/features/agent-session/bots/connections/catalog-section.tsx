import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import type { ConnectionPresentation } from "./panel-state";
import { buildCatalogGroups, type CatalogEntryStatus } from "./catalog-model";
import { ConnectionBrandTile } from "./brand-tile";
import { styles } from "./styles";

const STATUS_LABEL: Record<CatalogEntryStatus, string> = {
  registered: "Registered",
  disabled: "Registered · off",
  "not-set-up": "Not set up",
};

/**
 * Browsable list of well-known apps. Status reflects only the host's registered server
 * names; "Registered" is not proof of a working login. Setup opens the existing Tools owner.
 */
export function ConnectionCatalog({ view }: { view: ConnectionPresentation }) {
  const { t } = useTranslation();
  const { state, active, hasManageTools, manageTools } = view;
  const [query, setQuery] = useState("");
  const servers = state.snapshot?.servers;
  const groups = useMemo(() => buildCatalogGroups(servers ?? [], query), [servers, query]);
  return (
    <View style={styles.section}>
      <Text style={styles.title}>{t("botsActions.apps")}</Text>
      {!servers && (
        <Text style={styles.muted}>
          {t("Registered status is unavailable until this computer reports its connections.")}
        </Text>
      )}
      <FormTextInput
        accessibilityLabel={t("connectors.search")}
        placeholder={t("connectors.search")}
        onChangeText={setQuery}
        size="sm"
      />
      {groups.length === 0 && <Text style={styles.muted}>{t("connectors.empty")}</Text>}
      {groups.map((group) => (
        <View key={group.id} style={styles.section}>
          <Text accessibilityRole="header" style={styles.muted}>
            {t(group.label)}
          </Text>
          {group.rows.map((row) => (
            <View key={row.entry.id} style={styles.card}>
              <ConnectionBrandTile name={row.entry.id} />
              <View style={styles.cardBody}>
                <Text style={styles.title} numberOfLines={1}>
                  {row.entry.name}
                </Text>
                <Text style={styles.muted} numberOfLines={1}>
                  {t(STATUS_LABEL[row.status])}
                  {row.serverName ? ` · ${row.serverName}` : ""}
                </Text>
              </View>
              {row.status === "not-set-up" && hasManageTools && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!active}
                  accessibilityLabel={t("Set up {{name}} in Tools", { name: row.entry.name })}
                  onPress={manageTools}
                >
                  {t("botsActions.setUpInTools")}
                </Button>
              )}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
