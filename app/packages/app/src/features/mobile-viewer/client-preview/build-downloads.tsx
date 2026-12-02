import type { LocalPublishDownloadFile } from "@getpaseo/protocol/local-publish";
import { useCallback, useMemo, useEffect, useRef, useState } from "react";
import { Platform, Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { StyleSheet } from "react-native-unistyles";
import type { BuildDownloadSession } from "./build-download-session";
import {
  prepareBuildSave,
  transferBuildFile,
  BUILD_STREAMING_SAVE_MESSAGE,
} from "./build-download-transfer";

export function BuildDownloads({
  open,
}: {
  open(signal: AbortSignal): Promise<BuildDownloadSession>;
}) {
  const [session, setSession] = useState<BuildDownloadSession | null>(null);
  const [status, setStatus] = useState("Loading build files...");
  const [busy, setBusy] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const active = useRef(false);
  const generation = useRef(0);
  const locked = useRef(false);
  useEffect(() => {
    active.current = true;
    const epoch = ++generation.current;
    setBusy(false);
    locked.current = false;
    const abort = new AbortController();
    let current: BuildDownloadSession | null = null;
    setSession(null);
    void open(abort.signal)
      .then((value) => {
        if (abort.signal.aborted || epoch !== generation.current) {
          void value.close();
          return null;
        }
        current = value;
        setSession(value);
        setStatus(
          value.files.length
            ? "Only packaged build files. Download access does not grant project-file access."
            : "No build files available.",
        );
        return null;
      })
      .catch(() => {
        if (!abort.signal.aborted && epoch === generation.current)
          setStatus("Build files are unavailable. Reopen to check access.");
      });
    return () => {
      active.current = false;
      abort.abort();
      operation.current?.abort();
      void current?.close();
    };
  }, [open]);

  const download = useCallback(
    (file: LocalPublishDownloadFile) => {
      if (locked.current || !session) return;
      locked.current = true;
      const epoch = generation.current;
      const abort = new AbortController();
      operation.current = abort;
      // Picker starts in this synchronous click, preserving browser activation.
      const save = prepareBuildSave(file);
      setBusy(true);
      void (async () => {
        const prepared = await save;
        try {
          const source = await open(abort.signal);
          if (source.releaseId !== session.releaseId) {
            await source.close();
            throw new Error("PREVIEW_ACCESS_REVOKED");
          }
          await transferBuildFile(source, file, prepared.sink, abort.signal, (bytes) => {
            if (active.current && epoch === generation.current)
              setStatus(`${bytes.toLocaleString()} / ${file.size.toLocaleString()} bytes`);
          });
          if (active.current && epoch === generation.current) setStatus(prepared.result);
        } catch (error) {
          await prepared.sink.abort().catch(() => undefined);
          throw error;
        }
      })()
        .catch((error: unknown) => {
          if (!active.current || epoch !== generation.current) return;
          setStatus(downloadError(error));
        })
        .finally(() => {
          if (operation.current === abort) {
            locked.current = false;
            if (active.current && epoch === generation.current) setBusy(false);
          }
        });
    },
    [open, session],
  );
  const cancel = useCallback(() => operation.current?.abort(), []);
  const downloads = useMemo(
    () => new Map(session?.files.map((file) => [file.fileId, () => download(file)])),
    [session, download],
  );
  const fileRow = (file: LocalPublishDownloadFile) => {
    return (
      <View key={file.fileId} style={styles.row}>
        <Text style={styles.text}>
          {file.name} · {file.size.toLocaleString()} bytes
        </Text>
        {Platform.OS === "web" ? (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            accessibilityLabel={`Download ${file.name}`}
            onPress={downloads.get(file.fileId)}
          >
            Download
          </Button>
        ) : (
          <Text style={styles.text}>
            Download is unavailable on this device. Use a supported browser or desktop workflow.
          </Text>
        )}
      </View>
    );
  };
  return (
    <View style={styles.root} testID="build-files-list">
      <Text style={styles.text} accessibilityRole="header">
        Build files
      </Text>
      <Text style={styles.text} accessibilityLiveRegion="polite">
        {status}
      </Text>
      {session?.files.map(fileRow)}
      {busy ? (
        <Button variant="outline" onPress={cancel}>
          Cancel download
        </Button>
      ) : null}
    </View>
  );
}
function downloadError(error: unknown): string {
  if (error instanceof Error && error.name === "AbortError") return "Download canceled.";
  if (error instanceof Error && error.message === BUILD_STREAMING_SAVE_MESSAGE)
    return BUILD_STREAMING_SAVE_MESSAGE;
  return "Download failed or access changed. Reopen to check the current build.";
}
const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[3] },
  row: {
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
