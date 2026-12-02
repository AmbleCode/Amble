import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { HostedRenderedViewer } from "@/features/app-development/app-preview/rendered/index";
import { Button } from "@/components/ui/button";
import type { AppRenderedSession, AppStreamClient } from "./browser-channel";
import { BuildDownloads } from "./build-downloads";
import { PreviewAuthenticationSurface } from "@/features/mobile-viewer/preview-authentication";
import { AppBugReportSheet, type ReportText } from "@/features/diagnostics/app-bug-reports";

export function RenderedAppViewer({
  client,
  connectionId,
  title,
  downloads,
  onBack,
}: {
  client: AppStreamClient;
  connectionId: string;
  title: string;
  downloads?: boolean;
  onBack(): void;
}) {
  const [session, setSession] = useState<AppRenderedSession | null>(null);
  const [error, setError] = useState(false);
  const [files, setFiles] = useState(false);
  const [retry, setRetry] = useState(0);
  const [report, setReport] = useState(false);
  const activeSession = useRef<AppRenderedSession | null>(null);
  const sender = client.connections().find((entry) => entry.connectionId === connectionId);
  const hostScope = JSON.stringify([sender?.serverId ?? null, sender?.daemonPublicKeyB64 ?? null]);
  // Only unsent text survives this viewer's reconnect. Pixels and lease facts
  // belong to the disposed sheet and are never reused. A different connection
  // or client cannot inherit these notes, including late callbacks.
  const draft = useRef({
    client,
    connectionId,
    hostScope,
    text: { steps: "", expected: "", actual: "" } as ReportText,
  });
  if (
    draft.current.client !== client ||
    draft.current.connectionId !== connectionId ||
    draft.current.hostScope !== hostScope
  )
    draft.current = {
      client,
      connectionId,
      hostScope,
      text: { steps: "", expected: "", actual: "" },
    };
  const draftScope = draft.current;
  useEffect(() => {
    const abort = new AbortController();
    let current: AppRenderedSession | null = null;
    setSession(null);
    setError(false);
    setFiles(false);
    setReport(false);
    void client
      .openRendered(connectionId, abort.signal)
      .then((value) => {
        if (abort.signal.aborted) {
          void value.close();
          return null;
        }
        current = value;
        activeSession.current = value;
        setSession(value);
        return null;
      })
      .catch((reason: unknown) => {
        if (abort.signal.aborted) return;
        if (reason instanceof Error && reason.message === "PREVIEW_SOURCE_CHANGED")
          setRetry((value) => value + 1);
        else setError(true);
      });
    return () => {
      abort.abort();
      if (activeSession.current === current) activeSession.current = null;
      void current?.close();
    };
  }, [client, connectionId, hostScope, retry]);
  const openFiles = useCallback(
    (signal: AbortSignal) => client.openBuildDownloads(connectionId, signal),
    [client, connectionId],
  );
  const toggleFiles = useCallback(() => setFiles((value) => !value), []);
  const reopen = useCallback(() => setRetry((value) => value + 1), []);
  const openReport = useCallback(() => setReport(true), []);
  const closeReport = useCallback(() => setReport(false), []);
  const saveReportText = useCallback(
    (text: ReportText) => {
      if (draft.current === draftScope) draftScope.text = text;
    },
    [draftScope],
  );
  const reportSource = useMemo(
    () =>
      session
        ? {
            context: () => session.reportContext?.() ?? Promise.resolve(undefined),
            frame: session.frame,
            isActive: () => activeSession.current === session,
          }
        : undefined,
    [session],
  );
  const failure = useCallback(
    (reason: unknown) => {
      const changed = reason instanceof Error && reason.message === "PREVIEW_SOURCE_CHANGED";
      setSession(null);
      setError(!changed);
      setFiles(false);
      setReport(false);
      activeSession.current = null;
      void session?.close();
      if (changed) setRetry((value) => value + 1);
    },
    [session],
  );
  let content = <Text style={styles.text}>Opening app...</Text>;
  if (error)
    content = (
      <View>
        <Text style={styles.text} accessibilityRole="alert">
          App disconnected. Reopen to check access and the current build.
        </Text>
        <Button onPress={reopen}>Reopen app</Button>
      </View>
    );
  else if (session)
    content = (
      <HostedRenderedViewer
        key={`${connectionId}:${retry}`}
        width={session.width}
        height={session.height}
        frame={session.frame}
        input={session.input}
        onFailure={failure}
      />
    );
  return (
    <View style={styles.root} testID="shared-rendered-app">
      <View style={styles.bar}>
        <Button variant="ghost" size="sm" onPress={onBack}>
          Back to apps
        </Button>
        <Text style={styles.text} accessibilityRole="header">
          {title}
        </Text>
        {downloads ? (
          <Button variant="outline" size="sm" onPress={toggleFiles}>
            Download build
          </Button>
        ) : null}
        {session ? (
          <Button variant="outline" size="sm" onPress={openReport}>
            Report a problem
          </Button>
        ) : null}
      </View>
      {files && downloads ? <BuildDownloads key={connectionId} open={openFiles} /> : null}
      <PreviewAuthenticationSurface port={session?.authentication} title={title} active={!files} />
      {content}
      {report && session ? (
        <AppBugReportSheet
          key={`${connectionId}:${retry}`}
          title={title}
          width={session.width}
          height={session.height}
          previousText={draftScope.text}
          onTextChange={saveReportText}
          source={reportSource!}
          onClose={closeReport}
        />
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, gap: theme.spacing[3], padding: theme.spacing[3] },
  bar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
