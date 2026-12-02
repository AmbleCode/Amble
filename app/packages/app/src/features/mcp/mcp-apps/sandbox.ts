export const MCP_APP_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none';";
export function sandboxDocument(html: string, theme: "light" | "dark" = "light"): string {
  if (new TextEncoder().encode(html).length > 256 * 1024) throw new Error("MCP_APPS_LIMIT");
  const colorScheme = theme === "dark" ? "dark" : "light";
  const bytes = new TextEncoder().encode(
    `<!doctype html><meta name="color-scheme" content="${colorScheme}"><meta http-equiv="Content-Security-Policy" content="${MCP_APP_CSP}">${html}`,
  );
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const encoded = btoa(binary);
  // Only trusted code runs in the outer opaque document. Its frame-src blocks
  // inner self-navigation before dispatch; the inner opaque origin cannot edit it.
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${MCP_APP_CSP}"><style>html,body,iframe{margin:0;width:100%;height:100%;border:0}body{overflow:hidden}</style><iframe id="view" title="Untrusted tool UI" sandbox="allow-scripts" allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'; fullscreen 'none'" referrerpolicy="no-referrer"></iframe><script>
const view = document.getElementById('view');
let messages = 0;
window.addEventListener('message', event => {
  if (event.source === view.contentWindow && event.origin === 'null') {
    if (++messages > 128) { view.remove(); return; }
    const message = event.data;
    if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0' || typeof message.method !== 'string' || message.method.length > 128) return;
    const id = message.id;
    if (id === undefined && message.method === 'ui/notifications/initialized') {
      parent.postMessage({jsonrpc:'2.0',method:message.method}, '*'); return;
    }
    if (typeof id !== 'number' && (typeof id !== 'string' || id.length > 128)) return;
    parent.postMessage({jsonrpc:'2.0', id, method: message.method}, '*');
  } else if (event.source === parent) {
    const message = event.data;
    if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0') return;
    view.contentWindow.postMessage(message, '*');
  }
});
const decoded = new TextDecoder().decode(Uint8Array.from(atob('${encoded}'), char => char.charCodeAt(0)));
view.srcdoc = decoded;
</script>`;
}
/** Source binding is mandatory: an opaque origin alone cannot identify the sender. */
export function bindReadOnlyBridge(
  frame: HTMLIFrameElement,
  theme: "light" | "dark",
  onDenied: () => void,
  toolResult?: unknown,
) {
  let count = 0;
  let initialized = false;
  let delivered = false;
  const encoded = toolResult === undefined ? undefined : JSON.stringify(toolResult);
  if (encoded !== undefined && new TextEncoder().encode(encoded).length > 32768)
    throw new Error("MCP_APPS_LIMIT");
  const receive = (event: MessageEvent) => {
    if (event.source !== frame.contentWindow || event.origin !== "null") return;
    if (++count > 128) {
      frame.srcdoc = "";
      onDenied();
      return;
    }
    const message: unknown = event.data;
    if (!message || typeof message !== "object") return;
    const data = message as Record<string, unknown>;
    if (data.jsonrpc !== "2.0" || typeof data.method !== "string") return;
    if (data.method === "ui/notifications/initialized" && data.id === undefined) {
      if (initialized && !delivered && encoded !== undefined) {
        delivered = true;
        frame.contentWindow?.postMessage(
          { jsonrpc: "2.0", method: "ui/notifications/tool-result", params: JSON.parse(encoded) },
          "*",
        );
      }
      return;
    }
    if (typeof data.id !== "number" && (typeof data.id !== "string" || data.id.length > 128))
      return;
    if (data.method === "ui/initialize") {
      initialized = true;
      frame.contentWindow?.postMessage(
        {
          jsonrpc: "2.0",
          id: data.id,
          result: {
            protocolVersion: "2026-01-26",
            hostInfo: { name: "Amble read-only UI browser", version: "1.0.0" },
            hostCapabilities: {
              sandbox: {
                permissions: {},
                csp: {
                  connectDomains: [],
                  resourceDomains: [],
                  frameDomains: [],
                  baseUriDomains: [],
                },
              },
            },
            hostContext: { theme, displayMode: "inline", platform: "web" },
          },
        },
        "*",
      );
      return;
    }
    onDenied();
    frame.contentWindow?.postMessage(
      {
        jsonrpc: "2.0",
        id: data.id,
        error: {
          code: -32601,
          message:
            "MCP_APPS_READ_ONLY: Tool calls, resource requests, links and permissions are unavailable.",
        },
      },
      "*",
    );
  };
  window.addEventListener("message", receive);
  return () => window.removeEventListener("message", receive);
}
