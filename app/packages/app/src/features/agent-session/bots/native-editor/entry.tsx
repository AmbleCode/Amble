// Native hosts the same adapted MIT editor as web. No React Native or host modules enter this bundle.
import { createRoot } from "react-dom/client";
import type { ChangeEvent } from "react";
import RichEditor from "../upstream/editor/RichEditor";
import { inspectMarkdown } from "../upstream/editor/markdown";
import { documentEditorCss } from "./appearance";
import { preserveSourceEdit } from "./source-text";
import {
  EDITOR_MAX_CONTENT,
  editorLinkKind,
  type EditorConfiguration,
  type EditorEventPayload,
} from "./bridge";

type EditorWindow = Window & {
  ReactNativeWebView?: { postMessage(value: string): void };
  __lyreSongEditor?: { receive(configuration: EditorConfiguration): void };
};
const editorWindow = window as EditorWindow;
const mount = document.getElementById("song-editor");
if (!mount) throw new Error("SONG_EDITOR_MOUNT_MISSING");
const session = mount.dataset.session;
let configuration: EditorConfiguration | null = null;
let sequence = 0;
let content = "";
const post = (value: object) => editorWindow.ReactNativeWebView?.postMessage(JSON.stringify(value));
function emit(event: EditorEventPayload) {
  if (!configuration) return;
  post({
    ...event,
    version: 1,
    session,
    pageId: configuration.pageId,
    generation: configuration.generation,
    revision: configuration.revision,
    sequence: ++sequence,
  });
}
function change(next: string) {
  if (next.length > EDITOR_MAX_CONTENT) {
    emit({
      type: "notice",
      message: "This edit exceeds 100,000 characters. (SONG_EDITOR_TOO_LARGE)",
    });
    paint();
    return;
  }
  content = next;
  emit({ type: "change", content: next });
  if (configuration) {
    configuration = { ...configuration, content };
    paint();
  }
}
function changeSource(event: ChangeEvent<HTMLTextAreaElement>) {
  change(preserveSourceEdit(content, event.currentTarget.value));
}
function notice(message: string) {
  emit({ type: "notice", message });
}
function pageLink(href: string) {
  emit({ type: "link", href });
}
const style = document.createElement("style");
style.textContent = `${documentEditorCss}
html, body { margin: 0; padding: 0; background: var(--dots-surface); color: var(--dots-foreground); }
body { padding: 4px; box-sizing: border-box; }
.lyre-dots-document button { min-width: 44px; min-height: 44px; touch-action: manipulation; }
.song-source { box-sizing: border-box; width: 100%; min-height: 360px; resize: vertical; background: var(--dots-surface); color: var(--dots-foreground); border: 1px solid var(--dots-border); padding: 8px; font-family: var(--dots-mono-family); font-size: var(--dots-font-size); line-height: 1.6; }
.song-source-reason { font-family: var(--dots-font-family); font-size: var(--dots-small-size); color: var(--dots-muted); }
`;
document.head.append(style);
function applyTheme(theme: EditorConfiguration["theme"]) {
  const values: Record<string, string> = {
    foreground: theme.foreground,
    muted: theme.muted,
    surface: theme.background,
    border: theme.border,
    highlight: theme.highlight,
    "font-family": theme.fontFamily,
    "mono-family": theme.monoFamily,
    "font-size": `${theme.fontSize}px`,
    "small-size": `${theme.smallSize}px`,
  };
  for (const [name, value] of Object.entries(values))
    document.documentElement.style.setProperty(`--dots-${name}`, value);
}
function Document({ current }: { current: EditorConfiguration }) {
  const safety = inspectMarkdown(current.content);
  return (
    <div className="amble-dots-document">
      {!safety.supported && (
        <p className="song-source-reason" role="status">
          {safety.reason}
        </p>
      )}
      {current.source || !safety.supported ? (
        <textarea
          aria-label="Page content"
          className="song-source"
          maxLength={EDITOR_MAX_CONTENT}
          value={current.content}
          spellCheck={false}
          onChange={changeSource}
        />
      ) : (
        <RichEditor
          value={current.content}
          onChange={change}
          onNotice={notice}
          onPageLink={pageLink}
        />
      )}
    </div>
  );
}
const root = createRoot(mount);
function paint() {
  if (configuration)
    root.render(
      <Document
        key={`${configuration.pageId}:${configuration.generation}`}
        current={configuration}
      />,
    );
}
editorWindow.__lyreSongEditor = {
  receive(next) {
    if (
      next?.version !== 1 ||
      next.session !== session ||
      typeof next.pageId !== "string" ||
      next.pageId.length > 120 ||
      !Number.isSafeInteger(next.generation) ||
      next.generation < 1 ||
      !Number.isSafeInteger(next.revision) ||
      next.revision < 1 ||
      typeof next.content !== "string" ||
      next.content.length > EDITOR_MAX_CONTENT ||
      typeof next.source !== "boolean"
    )
      return;
    if (configuration && next.generation < configuration.generation) return;
    const replacement =
      !configuration ||
      next.generation !== configuration.generation ||
      next.pageId !== configuration.pageId;
    if (replacement) {
      sequence = 0;
      content = next.content;
    }
    // A theme/source toggle cannot overwrite a newer local keystroke still travelling to native.
    else if (next.acknowledgedSequence >= sequence) content = next.content;
    configuration = { ...next, content };
    applyTheme(next.theme);
    paint();
  },
};
document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s" && !event.isComposing) {
    event.preventDefault();
    emit({ type: "save" });
  }
});
document.addEventListener(
  "click",
  (event) => {
    const anchor = event.target instanceof Element ? event.target.closest("a") : null;
    if (!anchor) return;
    event.preventDefault();
    const href = anchor.getAttribute("href") ?? "";
    if (editorLinkKind(href)) emit({ type: "link", href });
    // The shared editor also handles modified clicks; the capture owner emits exactly once.
    event.stopPropagation();
  },
  true,
);
document.addEventListener("submit", (event) => event.preventDefault(), true);
window.open = () => null;
let lastHeight = 0;
let frame = 0;
const observer = new ResizeObserver(() => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    const height = Math.max(360, Math.min(4000, Math.ceil(mount.scrollHeight + 8)));
    if (configuration && height !== lastHeight) {
      lastHeight = height;
      emit({ type: "height", height });
    }
  });
});
observer.observe(mount);
window.addEventListener("pagehide", () => {
  observer.disconnect();
  cancelAnimationFrame(frame);
  root.unmount();
});
post({ version: 1, session, type: "ready" });
