import { afterEach, expect, test } from "vitest";
import { page } from "vitest/browser";
import { createEditorHtml } from "./html";
import { EditorSession, type EditorConfiguration, type EditorTheme } from "./bridge";
import { editorRuntimeScript, editorRuntimeHash } from "./runtime.generated";
interface EditorWindow extends Window {
  __lyreSongEditor: { receive(config: EditorConfiguration): void };
  KeyboardEvent: typeof KeyboardEvent;
  Event: typeof Event;
}
let frame: HTMLIFrameElement;
afterEach(() => frame?.remove());
const theme: EditorTheme = {
  foreground: "#111111",
  muted: "#555555",
  background: "#ffffff",
  border: "#cccccc",
  highlight: "#eeeeee",
  fontFamily: "system-ui",
  monoFamily: "monospace",
  fontSize: 16,
  smallSize: 12,
};
async function mount(content: string, width = 390) {
  await page.viewport(width, 900);
  const messages: string[] = [];
  frame = document.createElement("iframe");
  Object.assign(frame.style, { width: `${width - 24}px`, height: "700px", border: "0" });
  document.body.append(frame);
  const win = frame.contentWindow as EditorWindow;
  Object.assign(win, { ReactNativeWebView: { postMessage: (raw: string) => messages.push(raw) } });
  const session = new EditorSession("song-runtime-test-123456", { id: "p", revision: 7, content });
  win.document.open();
  win.document.write(createEditorHtml(editorRuntimeScript, editorRuntimeHash, session.session));
  win.document.close();
  await expect.poll(() => Boolean(win.__lyreSongEditor)).toBe(true);
  win.__lyreSongEditor.receive(session.configuration(false, theme));
  return { win, messages, session };
}
test("the generated offline editor retains unsupported bytes and routes source Save with the page revision", async () => {
  const source =
    "---\r\nraw: yes\r\n---\r\n![private](https://example.com/pixel)\r\n<div>keep exact HTML</div>\r\n";
  const { win, messages, session } = await mount(source);
  await expect.poll(() => win.document.querySelector("textarea")).toBeTruthy();
  expect(messages.map((raw) => JSON.parse(raw)).filter((event) => event.type === "change")).toEqual(
    [],
  );
  expect(win.document.querySelector("img, iframe, video, object")).toBeNull();
  const input = win.document.querySelector("textarea")!;
  input.dispatchEvent(
    new win.KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true, cancelable: true }),
  );
  const saves = messages.map((raw) => JSON.parse(raw)).filter((event) => event.type === "save");
  expect(saves).toHaveLength(1);
  expect(saves[0]).toMatchObject({
    pageId: "p",
    revision: 7,
    generation: 1,
    session: session.session,
  });
  expect(session.configuration(true, theme).content).toBe(source);
});
test("the generated shared editor offers formatting, slash blocks, undo/redo and safe page links", async () => {
  const { win, messages, session } = await mount(
    "# Heading\n\n[Other page](/dots?space=s&page=other)\n\nText.",
  );
  await expect.poll(() => win.document.querySelector(".ProseMirror")).toBeTruthy();
  for (const label of [
    "Bold",
    "Italic",
    "Bullet list",
    "Numbered list",
    "Quote",
    "Code block",
    "Add link",
    "Undo",
    "Redo",
  ])
    expect(win.document.querySelector(`[aria-label="${label}"]`)).toBeTruthy();
  const link = win.document.querySelector("a")!;
  link.click();
  expect(
    messages.map((raw) => JSON.parse(raw)).filter((event) => event.type === "link"),
  ).toMatchObject([{ href: "/dots?space=s&page=other", pageId: "p", revision: 7 }]);
  // Exercise the actual editor through its DOM, rather than a second editor fixture.
  const editor = win.document.querySelector<HTMLElement>(".ProseMirror")!;
  editor.focus();
  const range = win.document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);
  win.getSelection()!.removeAllRanges();
  win.getSelection()!.addRange(range);
  win.document.execCommand("insertParagraph");
  win.document.execCommand("insertText", false, "/");
  await expect.poll(() => win.document.querySelector('[aria-label="Insert block"]')).toBeTruthy();
  const heading = [...win.document.querySelectorAll<HTMLButtonElement>(".slash-menu button")].find(
    (button) => button.textContent?.startsWith("Heading 2"),
  )!;
  heading.click();
  await expect.poll(() => win.document.querySelector(".ProseMirror h2")).toBeTruthy();
  const insertedHeading = win.document.querySelector<HTMLElement>(".ProseMirror h2")!;
  editor.focus();
  const headingRange = win.document.createRange();
  headingRange.selectNodeContents(insertedHeading);
  headingRange.collapse(false);
  win.getSelection()!.removeAllRanges();
  win.getSelection()!.addRange(headingRange);
  win.document.execCommand("insertText", false, "Inserted heading");
  await expect
    .poll(() =>
      messages
        .map((raw) => JSON.parse(raw))
        .some((event) => event.type === "change" && event.content.includes("## ")),
    )
    .toBe(true);
  await expect
    .poll(() =>
      messages
        .map((raw) => JSON.parse(raw))
        .some((event) => event.type === "change" && event.content.includes("## Inserted heading")),
    )
    .toBe(true);
  const undo = win.document.querySelector<HTMLButtonElement>('[aria-label="Undo"]')!;
  expect(undo.disabled).toBe(false);
  undo.click();
  await expect
    .poll(() => win.document.querySelector<HTMLButtonElement>('[aria-label="Redo"]')!.disabled)
    .toBe(false);
  // A different reviewed revision replaces the old content and cannot reuse its edits.
  session.reconcile({ id: "p", revision: 30, content: "# Computer version" });
  win.__lyreSongEditor.receive(session.configuration(false, theme));
  await expect
    .poll(() => win.document.querySelector(".ProseMirror")?.textContent)
    .toContain("Computer version");
});
test("the generated document enforces CSP for network/embedded assets and treats hostile source as text", async () => {
  const { win } = await mount(
    "</textarea><script>window.songInjected=true</script>\n![image](https://example.com/x.png)",
  );
  await expect.poll(() => win.document.querySelector("textarea")).toBeTruthy();
  expect((win as unknown as { songInjected?: boolean }).songInjected).toBeUndefined();
  const violations: string[] = [];
  win.document.addEventListener("securitypolicyviolation", (event) =>
    violations.push(event.effectiveDirective),
  );
  await win.fetch("https://example.com/song-must-not-fetch").catch(() => undefined);
  const image = win.document.createElement("img");
  image.src = "https://example.com/song-must-not-load.png";
  win.document.body.append(image);
  await expect.poll(() => violations).toContain("connect-src");
  await expect.poll(() => violations).toContain("img-src");
});
