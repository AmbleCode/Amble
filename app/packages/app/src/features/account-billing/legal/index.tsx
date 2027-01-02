import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View, type ListRenderItemInfo } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { AdaptiveModalSheet, FULL_SHEET_SNAP_POINTS } from "@/components/adaptive-modal-sheet";
import { FlatList } from "@/components/ui/scroll-view";
import { splitNotice } from "./blocks";
import { legalDocuments, type LegalDocument } from "./documents";
import { loadLegalDocument } from "./load-document";
import { AmbleLicenseLink } from "./license";
import { PrivacyPolicyLink } from "./policy";

function DocumentButton({
  entry,
  onSelect,
}: {
  entry: LegalDocument;
  onSelect: (document: LegalDocument) => void;
}) {
  const select = useCallback(() => onSelect(entry), [entry, onSelect]);
  return (
    <Button variant="ghost" onPress={select}>
      {entry.title}
    </Button>
  );
}

function renderBlock({ item, index }: ListRenderItemInfo<string>) {
  return (
    <Text selectable style={styles.text} testID={`legal-block-${index}`}>
      {item}
    </Text>
  );
}

export function LegalSection() {
  const { t } = useTranslation();
  const header = useMemo(() => ({ title: t("phoneAudit.legal.licenses") }), [t]);
  const [visible, setVisible] = useState(false);
  const [document, setDocument] = useState<LegalDocument>(legalDocuments[0]);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ text: string; failed: boolean } | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setState(null);
    void loadLegalDocument(document).then(
      (text) => {
        if (active) setState({ text, failed: false });
        return undefined;
      },
      () => {
        if (active) setState({ text: "", failed: true });
      },
    );
    return () => {
      active = false;
    };
  }, [visible, document, attempt]);

  const show = useCallback(() => setVisible(true), []);
  const hide = useCallback(() => setVisible(false), []);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const blocks = useMemo(() => (state && !state.failed ? splitNotice(state.text) : []), [state]);
  const blockKey = useCallback(
    (_: string, index: number) => `${document.file}:${index}`,
    [document],
  );
  const listHeader = useMemo(
    () => (
      <View style={styles.content}>
        <Text style={styles.scope}>{t("phoneAudit.legal.scope")}</Text>
        <View style={styles.documents}>
          {legalDocuments.map((entry) => (
            <DocumentButton key={entry.file} entry={entry} onSelect={setDocument} />
          ))}
        </View>
        {!state ? <Text style={styles.text}>{t("phoneAudit.legal.loading")}</Text> : null}
        {state?.failed ? (
          <>
            <Text style={styles.text}>{t("phoneAudit.legal.unavailable")}</Text>
            <Button onPress={retry}>{t("common.actions.retry")}</Button>
          </>
        ) : null}
      </View>
    ),
    [t, state, retry],
  );
  return (
    <>
      <View style={styles.links}>
        <AmbleLicenseLink />
        <Text style={styles.separator} accessible={false} importantForAccessibility="no">
          ·
        </Text>
        <Button variant="ghost" size="sm" testID="open-third-party-licenses" onPress={show}>
          {t("phoneAudit.legal.licenses")}
        </Button>
        <Text style={styles.separator} accessible={false} importantForAccessibility="no">
          ·
        </Text>
        <PrivacyPolicyLink size="sm" />
      </View>
      <AdaptiveModalSheet
        visible={visible}
        onClose={hide}
        header={header}
        testID="third-party-licenses"
        scrollable={false}
        desktopHeight="85%"
        snapPoints={FULL_SHEET_SNAP_POINTS}
      >
        {/* The notices are megabytes long. One text view for a whole document crashes the
            app, so only the blocks near the screen are drawn. */}
        {/* A list per document: cell sizes measured for one leave blank gaps in the next. */}
        <FlatList
          key={document.file}
          testID="legal-document"
          style={styles.list}
          data={blocks}
          renderItem={renderBlock}
          keyExtractor={blockKey}
          ListHeaderComponent={listHeader}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
        />
      </AdaptiveModalSheet>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  links: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
  },
  separator: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  list: { flex: 1, minHeight: 0 },
  content: { gap: theme.spacing[3], marginBottom: theme.spacing[3] },
  documents: { gap: theme.spacing[1], alignItems: "flex-start" },
  scope: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, lineHeight: 21 },
}));
