import { describe, expect, it } from "vitest";
import {
  EditorSession,
  editorInjection,
  editorLinkKind,
  isEditorReady,
  type EditorTheme,
} from "./bridge";
import { allowEditorNavigation, createEditorHtml } from "./html";
const theme: EditorTheme = {
  foreground: "#111",
  muted: "#555",
  background: "#fff",
  border: "#ccc",
  highlight: "#eee",
  fontFamily: "system-ui",
  monoFamily: "monospace",
  fontSize: 16,
  smallSize: 12,
};
const page = { id: "page-one", revision: 4, content: "# Original\r\n\r\nKeep me." };
const token = "session-one-123456789";
function event(session: EditorSession, sequence: number, fields: object = {}) {
  return JSON.stringify({
    version: 1,
    session: token,
    pageId: page.id,
    generation: session.generation,
    revision: session.revision,
    sequence,
    type: "save",
    ...fields,
  });
}
describe("offline Bots document bridge", () => {
  it("preserves exact source and accepts ordered rapid changes before React echoes", () => {
    const bridge = new EditorSession(token, page);
    expect(bridge.configuration(false, theme).content).toBe(page.content);
    expect(bridge.accept(event(bridge, 1, { type: "change", content: "first" }))).toMatchObject({
      content: "first",
    });
    expect(bridge.reconcile(page)).toBe(false);
    expect(bridge.accept(event(bridge, 2, { type: "change", content: "latest" }))).toMatchObject({
      content: "latest",
    });
    expect(bridge.reconcile({ ...page, revision: 5, content: "first" })).toBe(false);
    expect(bridge.reconcile({ ...page, revision: 6, content: "latest" })).toBe(false);
    expect(bridge.configuration(true, theme)).toMatchObject({
      generation: 1,
      revision: 4,
      content: "latest",
      acknowledgedSequence: 2,
    });
  });
  it("invalidates old messages on a reviewed external replacement", () => {
    const bridge = new EditorSession(token, page);
    const stale = event(bridge, 1, { type: "change", content: "old window" });
    expect(bridge.reconcile({ ...page, revision: 9, content: "computer version" })).toBe(true);
    expect(bridge.accept(stale)).toBeNull();
    expect(bridge.content).toBe("computer version");
    expect(bridge.accept(event(bridge, 1))).toMatchObject({ type: "save", revision: 9 });
  });
  it("invalidates page changes even if content and revision happen to match", () => {
    const bridge = new EditorSession(token, page);
    const stale = event(bridge, 1);
    bridge.reconcile({ ...page, id: "page-two" });
    expect(bridge.accept(stale)).toBeNull();
  });
  it.each([
    { session: "other-session" },
    { pageId: "page-two" },
    { revision: 3 },
    { generation: 99 },
    { sequence: 2 },
    { sequence: -1 },
    { sequence: 1.5 },
    { type: "hostRpc" },
    { type: "change", content: "x".repeat(100001) },
    { type: "height", height: Infinity },
    { type: "height", height: 99999 },
    { type: "notice", message: "x".repeat(501) },
    { type: "link", href: "javascript:alert(1)" },
  ])("denies malformed or unauthorized message %j without advancing the stream", (patch) => {
    const bridge = new EditorSession(token, page);
    expect(bridge.accept(event(bridge, 1, patch))).toBeNull();
    expect(bridge.accept(event(bridge, 1))).toMatchObject({ type: "save" });
    expect(bridge.accept(event(bridge, 1))).toBeNull();
  });
  it("denies malformed/oversized JSON and binds the readiness message to this mount", () => {
    const bridge = new EditorSession(token, page);
    for (const raw of ["null", "[]", "{", "x".repeat(700000)])
      expect(bridge.accept(raw)).toBeNull();
    expect(
      isEditorReady(JSON.stringify({ version: 1, session: token, type: "ready" }), token),
    ).toBe(true);
    expect(
      isEditorReady(JSON.stringify({ version: 1, session: "stale", type: "ready" }), token),
    ).toBe(false);
  });
  it("serializes hostile source as inert JSON without changing a character", () => {
    const source =
      '</script><script>alert("private")</script>\u2028\u2029\r\n![image](https://example.com/x.png)';
    const bridge = new EditorSession(token, { ...page, content: source });
    const injected = editorInjection(bridge.configuration(true, theme));
    expect(injected).not.toContain("</script>");
    const raw = injected.slice(injected.indexOf("(") + 1, injected.lastIndexOf(")"));
    expect(JSON.parse(raw).content).toBe(source);
  });
  it("allows only local page or explicit public URL link handoffs", () => {
    expect(editorLinkKind("/#/spaces/s/pages/p")).toBe("page");
    expect(editorLinkKind("/bots?space=s&page=p")).toBe("page");
    expect(editorLinkKind("/dots?space=s&page=p")).toBe("page");
    expect(editorLinkKind("https://example.com/a?b=c")).toBe("external");
    for (const href of [
      "file:///private",
      "javascript:x",
      "data:text/html,x",
      "//evil.test/bots?space=s",
      "//evil.test/dots?space=s",
      "https://name:secret@example.com",
      "https://example.com\n",
      "/bots?space=",
      "/dots?space=",
    ])
      expect(editorLinkKind(href)).toBeNull();
  });
  it("denies every navigation except the initial inline document and applies offline CSP", () => {
    for (const href of [
      "https://example.com",
      "http://127.0.0.1",
      "file:///private",
      "data:text/html,x",
      "about:blank#x",
    ])
      expect(allowEditorNavigation(href)).toBe(false);
    expect(allowEditorNavigation("about:blank")).toBe(true);
    const html = createEditorHtml("/* local runtime */", "a".repeat(43) + "=", token);
    for (const directive of [
      "default-src 'none'",
      "connect-src 'none'",
      "img-src 'none'",
      "frame-src 'none'",
      "form-action 'none'",
    ])
      expect(html).toContain(directive);
    expect(html).not.toContain(page.content);
    expect(() => createEditorHtml("</script>", "a".repeat(43) + "=", token)).toThrow(
      "SONG_EDITOR_SCRIPT_INVALID",
    );
  });
});
