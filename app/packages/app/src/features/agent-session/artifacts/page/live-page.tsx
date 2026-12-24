import { useCallback, useMemo, useRef } from "react";
import { Platform, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { usePreviewActivity } from "@/features/preview-lifecycle/preview-idle/activity";
import { HtmlFrame } from "@/html-frame";
import type { HtmlFrameHandle } from "@/html-frame/types";
import type { ArtifactsPorts } from "../client";
import { buildLivePageDocument } from "./document";
import { createPageStorage } from "./storage";

export interface LivePageProps {
  ports: ArtifactsPorts;
  artifactId: string;
  html: string;
  /** An older version or an archived page reads its data and cannot change it. */
  readOnly: boolean;
}

/**
 * One published page, running. It is untrusted: no network, no app access, and the only
 * message acted on is a call for its own saved data. Give it a new `key` to reload it.
 */
export function LivePage({ ports, artifactId, html, readOnly }: LivePageProps) {
  const frame = useRef<HtmlFrameHandle>(null);
  const activity = usePreviewActivity();
  const storage = useMemo(
    () => createPageStorage({ ports, artifactId, readOnly }),
    [ports, artifactId, readOnly],
  );
  const document = useMemo(
    () => buildLivePageDocument(html, Platform.OS === "web" ? "web" : "native"),
    [html],
  );
  const onMessage = useCallback(
    (message: unknown) => {
      if (!message || typeof message !== "object") return;
      const data = message as { type?: unknown; ambleStorage?: { id?: unknown } };
      if (data.type === "amble.preview.activity") {
        activity();
        return;
      }
      const call = data.ambleStorage;
      if (!call || typeof call.id !== "number") return;
      const { id } = call;
      void storage.answer(call).then((answer) => {
        frame.current?.postMessage({ ambleStorageReply: { id, ...answer } });
        return undefined;
      });
    },
    [storage, activity],
  );
  return (
    <View style={styles.page} testID="live-page">
      <HtmlFrame ref={frame} html={document} onMessage={onMessage} fill scrollEnabled />
    </View>
  );
}

const styles = StyleSheet.create(() => ({
  // Pages are written for a light browser default unless they style themselves.
  page: { flex: 1, minHeight: 0, backgroundColor: "white" },
}));
