import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Image, ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useHosts } from "@/runtime/host-runtime";
import type { ShareDestination } from "./destinations";
import type { SharedDocument, SharedImage } from "./model";

export interface ShareInSheetProps {
  images: readonly SharedImage[];
  documents: readonly SharedDocument[];
  /** Shared text or a new chat link's text, shown whole before the person picks where it goes. */
  text: string | null;
  /** Whether this came from a new chat link, which has its own headings and errors. */
  fromLink: boolean;
  /** A new chat link whose text was over the limit: nothing can be continued. */
  linkTooLong: boolean;
  skippedCount: number;
  destinations: readonly ShareDestination[];
  busy: boolean;
  failed: boolean;
  onChoose: (destination: ShareDestination) => void;
  onClose: () => void;
}

function Thumb({ uri }: { uri: string }) {
  const source = useMemo(() => ({ uri }), [uri]);
  return <Image source={source} style={styles.thumb} />;
}

function DocumentName({ document }: { document: SharedDocument }) {
  return (
    <View style={styles.document}>
      <Text style={styles.label} numberOfLines={1}>
        {document.fileName || document.mimeType}
      </Text>
    </View>
  );
}

function DestinationRow(props: {
  destination: ShareDestination;
  hostLabel: string | null;
  busy: boolean;
  onChoose: (destination: ShareDestination) => void;
}) {
  const { destination, hostLabel, busy, onChoose } = props;
  const choose = useCallback(() => onChoose(destination), [destination, onChoose]);
  return (
    <PressHighlight
      accessibilityRole="button"
      disabled={busy}
      onPress={choose}
      style={styles.row}
      testID={`share-in-destination-${destination.key}`}
    >
      <Text style={styles.label} numberOfLines={1}>
        {destination.label}
      </Text>
      {hostLabel ? (
        <Text style={styles.body} numberOfLines={1}>
          {hostLabel}
        </Text>
      ) : null}
    </PressHighlight>
  );
}

function DestinationList(props: {
  destinations: readonly ShareDestination[];
  fromLink: boolean;
  busy: boolean;
  onChoose: (destination: ShareDestination) => void;
}) {
  const { destinations, fromLink, busy, onChoose } = props;
  const { t } = useTranslation();
  const hosts = useHosts();
  const hostLabels = useMemo(
    () => new Map(hosts.map((host) => [host.serverId, host.label])),
    [hosts],
  );
  const showHost = hosts.length > 1;
  if (destinations.length === 0) {
    return (
      <Text style={styles.body}>
        {t(fromLink ? "shareIn.linkNoProjects" : "shareIn.noProjects")}
      </Text>
    );
  }
  return (
    <View style={styles.list}>
      {destinations.map((destination) => (
        <DestinationRow
          key={destination.key}
          destination={destination}
          hostLabel={
            showHost ? (hostLabels.get(destination.serverId) ?? destination.serverId) : null
          }
          busy={busy}
          onChoose={onChoose}
        />
      ))}
    </View>
  );
}

/** Mounted only while a share is waiting. Opening it sends nothing. */
export function ShareInSheet(props: ShareInSheetProps) {
  const {
    images,
    documents,
    text,
    fromLink,
    linkTooLong,
    skippedCount,
    destinations,
    busy,
    failed,
  } = props;
  const { onChoose, onClose } = props;
  const attachmentCount = images.length + documents.length;
  const { t } = useTranslation();
  const header = useMemo(
    () => ({ title: t(fromLink ? "shareIn.linkTitle" : "shareIn.title") }),
    [fromLink, t],
  );

  return (
    <AdaptiveModalSheet
      visible
      onClose={onClose}
      header={header}
      desktopMaxWidth={520}
      testID="share-in-sheet"
    >
      <View style={styles.content}>
        <View style={styles.thumbs}>
          {images.map((image) => (
            <Thumb key={image.uri} uri={image.uri} />
          ))}
          {documents.map((document) => (
            <DocumentName key={`${document.uri}-${document.fileName ?? ""}`} document={document} />
          ))}
        </View>
        {text !== null ? (
          <ScrollView style={styles.linkText} testID="share-in-link-text">
            <Text style={styles.label} selectable>
              {text}
            </Text>
          </ScrollView>
        ) : null}
        {linkTooLong ? (
          <Text style={styles.error}>{t("shareIn.linkTooLong")}</Text>
        ) : (
          <Text style={styles.body}>
            {fromLink || attachmentCount === 0
              ? t("shareIn.linkIntro")
              : t("shareIn.intro", { count: attachmentCount })}
          </Text>
        )}
        {skippedCount > 0 ? (
          <Text style={styles.body}>{t("shareIn.skipped", { count: skippedCount })}</Text>
        ) : null}
        {failed ? (
          <Text style={styles.error}>{t(fromLink ? "shareIn.linkFailed" : "shareIn.failed")}</Text>
        ) : null}
        {linkTooLong ? null : (
          <DestinationList
            destinations={destinations}
            fromLink={fromLink}
            busy={busy}
            onChoose={onChoose}
          />
        )}
        {busy ? <ActivityIndicator /> : null}
        <Button variant="outline" onPress={onClose} disabled={busy} testID="share-in-cancel">
          {t("shareIn.cancel")}
        </Button>
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  content: { gap: theme.spacing[4] },
  thumbs: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  thumb: { width: 72, height: 72, borderRadius: theme.borderRadius.md },
  document: {
    maxWidth: 180,
    minHeight: 40,
    justifyContent: "center",
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing[3],
  },
  list: { gap: theme.spacing[2] },
  linkText: {
    maxHeight: 200,
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[3],
  },
  row: {
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[4],
    minHeight: 48,
    gap: theme.spacing[1],
  },
  label: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  body: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
