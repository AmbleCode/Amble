import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import type { McpAppDocument, McpAppsClient, McpAppDeclaration } from "./contracts";
import { bindReadOnlyBridge, sandboxDocument } from "./sandbox";
const frameStyle = { width: "100%", height: "min(60vh, 480px)", border: 0 };

export interface McpAppsBrowserProps {
  client: McpAppsClient;
  serverName: string;
  /** Changes on host/project/session/grant changes; composition must unmount when hidden or revoked. */
  scopeKey: string;
  supported: boolean;
  theme?: "light" | "dark";
}
export function McpAppSandbox({
  document,
  theme = "light",
  toolResult,
}: {
  document: McpAppDocument;
  theme?: "light" | "dark";
  toolResult?: unknown;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [denied, setDenied] = useState(false);
  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    const dispose = bindReadOnlyBridge(frame, theme, () => setDenied(true), toolResult);
    frame.srcdoc = sandboxDocument(document.html, theme);
    return () => {
      dispose();
      frame.srcdoc = "";
    };
  }, [document, theme, toolResult]);
  return (
    <View style={styles.surface}>
      <Text style={styles.text}>
        Read-only UI · {document.serverName} · {document.toolName}
      </Text>
      <Text style={styles.muted}>
        Local interaction is available. Tool calls, external resources, links and browser
        permissions are blocked.
      </Text>
      {denied ? (
        <Text accessibilityRole="alert" style={styles.text}>
          MCP_APPS_READ_ONLY: This UI requested an unavailable host action.
        </Text>
      ) : null}
      <iframe
        ref={ref}
        title={`${document.toolName} read-only UI`}
        sandbox="allow-scripts"
        allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'; fullscreen 'none'"
        referrerPolicy="no-referrer"
        style={frameStyle}
      />
      <Text style={styles.muted}>
        Declared resource: {document.resourceUri}.{" "}
        {toolResult === undefined
          ? "This browser has no conversation tool result."
          : "Initialized from this completed conversation tool result."}{" "}
        Continue in the conversation for text results.
      </Text>
    </View>
  );
}
export function McpAppsBrowser(props: McpAppsBrowserProps) {
  return <BrowserSession key={`${props.scopeKey}:${props.serverName}`} {...props} />;
}
function BrowserSession({ client, serverName, supported, theme }: McpAppsBrowserProps) {
  const [items, setItems] = useState<McpAppDeclaration[] | null>(null);
  const [document, setDocument] = useState<McpAppDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const alive = useRef(true);
  const pending = useRef(false);
  const cancellation = useRef(new AbortController());
  useEffect(() => {
    alive.current = true;
    if (cancellation.current.signal.aborted) cancellation.current = new AbortController();
    return () => {
      alive.current = false;
      cancellation.current.abort();
    };
  }, []);
  const browse = useCallback(
    async (item?: McpAppDeclaration) => {
      if (pending.current) return;
      pending.current = true;
      setBusy(true);
      setError(false);
      setDocument(null);
      try {
        if (item) {
          const next = await client.read(
            serverName,
            item.toolName,
            item.resourceUri,
            cancellation.current.signal,
          );
          if (
            next.serverName !== serverName ||
            next.toolName !== item.toolName ||
            next.resourceUri !== item.resourceUri ||
            next.mimeType !== "text/html;profile=mcp-app" ||
            next.provenance !== "tools/list → resources/read"
          )
            throw new Error("MCP_APPS_RESOURCE");
          if (
            alive.current &&
            next.serverName === serverName &&
            next.toolName === item.toolName &&
            next.resourceUri === item.resourceUri &&
            next.provenance === "tools/list → resources/read"
          )
            setDocument(next);
        } else {
          const next = await client.list(serverName, cancellation.current.signal);
          if (alive.current) setItems(next);
        }
      } catch {
        if (alive.current) setError(true);
      } finally {
        pending.current = false;
        if (alive.current) setBusy(false);
      }
    },
    [client, serverName],
  );
  const onBrowse = useCallback(() => {
    void browse();
  }, [browse]);
  if (!supported)
    return (
      <Text style={styles.text}>
        Update this computer to browse declared MCP UIs. Existing tools and conversation text remain
        available.
      </Text>
    );
  return (
    <View style={styles.surface}>
      <Text style={styles.text}>Declared UIs · {serverName}</Text>
      <Button onPress={onBrowse} disabled={busy} accessibilityLabel="Browse declared UIs">
        {busy ? "Reading…" : "Browse declared UIs"}
      </Button>
      {error ? (
        <Text accessibilityRole="alert" style={styles.text}>
          MCP_APPS_READ_FAILED: Could not read this UI. Check the selected computer’s Tools
          configuration or continue with conversation text.
        </Text>
      ) : null}
      {items?.length === 0 ? (
        <Text style={styles.muted}>
          This server declared no supported UIs. Continue with conversation text.
        </Text>
      ) : null}
      {items?.map((item) => (
        <DeclarationButton
          key={`${item.toolName}:${item.resourceUri}`}
          busy={busy}
          item={item}
          browse={browse}
        />
      ))}
      {document ? (
        <McpAppSandbox
          key={`${document.toolName}:${document.resourceUri}`}
          document={document}
          theme={theme}
        />
      ) : null}
    </View>
  );
}
function DeclarationButton({
  busy,
  item,
  browse,
}: {
  busy: boolean;
  item: McpAppDeclaration;
  browse(item: McpAppDeclaration): Promise<void>;
}) {
  const onPress = useCallback(() => {
    void browse(item);
  }, [browse, item]);
  return (
    <Button
      disabled={busy}
      variant="outline"
      onPress={onPress}
      accessibilityLabel={`Open ${item.toolName} read-only UI`}
    >
      {item.toolName}
    </Button>
  );
}
const styles = StyleSheet.create((theme) => ({
  surface: {
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    backgroundColor: theme.colors.surface0,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
