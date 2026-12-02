import {
  useChordsEditorAdapter,
  ChordsEditorBlocks,
  type ChordsExtensionScope,
} from "./extensions/index";
import { Text, View } from "react-native";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type ComponentProps,
  type ComponentType,
  type KeyboardEventHandler,
  type MouseEventHandler,
} from "react";
import { withUnistyles } from "react-native-unistyles";
import RichEditor from "./upstream/editor/RichEditor";
import { inspectMarkdown } from "./upstream/editor/markdown";
import type { Page } from "./model";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import {
  documentEditorCss,
  editorLinkKind,
  preserveSourceEdit,
  editorThemeProps,
  type EditorTheme,
} from "./native-editor";
import { useChordsStyles } from "./styles";

export const supportsVisualEditor = true;
function DocumentEditorView({
  page,
  source,
  onChange,
  onNotice,
  onSave,
  onPageLink,
  palette,
  extensionScope,
}: {
  extensionScope?: ChordsExtensionScope;
  page: Page;
  source: boolean;
  onChange(content: string): void;
  onNotice(message: string): void;
  onSave(): void;
  onPageLink(href: string): void;
  palette: EditorTheme;
}) {
  const styles = useChordsStyles();
  const validateTemplate = useCallback((markdown: string) => {
    if (!inspectMarkdown(markdown).supported) throw new Error("CHORDS_EXTENSION_INVALID");
  }, []);
  const adapter = useChordsEditorAdapter(validateTemplate);
  const sourceInput = useRef<EditingTextInputHandle>(null);
  const safety = inspectMarkdown(page.content);
  useEffect(() => {
    // A reviewed computer-version replacement must update an already-open source input.
    if (sourceInput.current && sourceInput.current.getText() !== page.content)
      sourceInput.current.replaceText(page.content);
  }, [page.id, page.content, source, safety.supported]);
  const editorStyle = useMemo(
    () =>
      ({
        "--dots-foreground": palette.foreground,
        "--dots-font-size": `${palette.fontSize}px`,
        "--dots-small-size": `${palette.smallSize}px`,
        "--dots-font-family": palette.fontFamily,
        "--dots-border": palette.border,
        "--dots-highlight": palette.highlight,
        "--dots-muted": palette.muted,
        "--dots-surface": palette.background,
      }) as CSSProperties,
    [
      palette.foreground,
      palette.fontSize,
      palette.smallSize,
      palette.fontFamily,
      palette.border,
      palette.highlight,
      palette.muted,
      palette.background,
    ],
  );
  const saveShortcut = useCallback<KeyboardEventHandler<HTMLDivElement>>(
    (event) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "s" &&
        !event.nativeEvent.isComposing
      ) {
        event.preventDefault();
        onSave();
      }
    },
    [onSave],
  );
  const openPageLink = useCallback<MouseEventHandler<HTMLDivElement>>(
    (event) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const anchor = event.target instanceof Element ? event.target.closest("a") : null;
      const href = anchor?.getAttribute("href");
      if (href && editorLinkKind(href) === "page") {
        event.preventDefault();
        event.stopPropagation();
        onPageLink(href);
      }
    },
    [onPageLink],
  );
  const changeSource = useCallback(
    (text: string) => {
      const next = preserveSourceEdit(page.content, text);
      if (next.length <= 100000) onChange(next);
      else {
        sourceInput.current?.replaceText(page.content);
        onNotice("This edit exceeds 100,000 characters. (SONG_EDITOR_TOO_LARGE)");
      }
    },
    [page.content, onChange, onNotice],
  );
  return (
    <View style={styles.section}>
      <div
        className="amble-dots-document"
        style={editorStyle}
        // RN Web text inputs stop keydown bubbling. Capture keeps Save scoped to this editor.
        onKeyDownCapture={saveShortcut}
        onClickCapture={openPageLink}
      >
        <style>
          {documentEditorCss +
            `
        .slash-menu { --dots-border: ${palette.border}; --dots-surface: ${palette.background}; --dots-foreground: ${palette.foreground}; --dots-highlight: ${palette.highlight}; --dots-muted: ${palette.muted}; --dots-font-family: ${palette.fontFamily}; --dots-small-size: ${palette.smallSize}px; }
      `}
        </style>
        {!safety.supported && <Text style={styles.muted}>{safety.reason}</Text>}
        {source || !safety.supported ? (
          <FormTextInput
            key={page.id}
            ref={sourceInput}
            accessibilityLabel="Page content"
            initialValue={page.content}
            maxLength={100000}
            multiline
            style={styles.editor}
            onChangeText={changeSource}
          />
        ) : (
          <>
            <ChordsEditorBlocks scope={extensionScope} adapter={adapter} />
            <RichEditor
              additionalBlocks={adapter.getBlocks}
              key={page.id}
              value={page.content}
              onChange={onChange}
              onNotice={onNotice}
              onPageLink={onPageLink}
            />
          </>
        )}
      </div>
    </View>
  );
}
export const DocumentEditor: ComponentType<
  Omit<ComponentProps<typeof DocumentEditorView>, "palette">
> = withUnistyles(DocumentEditorView, editorThemeProps);
