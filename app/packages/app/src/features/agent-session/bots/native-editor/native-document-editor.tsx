import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
} from "react";
import { Text, View } from "react-native";
import { WebView } from "react-native-webview";
import { randomUUID } from "expo-crypto";
import { withUnistyles } from "react-native-unistyles";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { openExternalUrl } from "@/utils/open-external-url";
import type { Page } from "../model";
import { styles } from "../styles";
import {
  EditorSession,
  editorInjection,
  editorLinkKind,
  isEditorReady,
  type EditorTheme,
} from "./bridge";
import { createEditorHtml, allowEditorNavigation } from "./html";
import { editorRuntimeScript, editorRuntimeHash } from "./runtime.generated";
import { preserveSourceEdit } from "./source-text";
import { editorThemeProps } from "./theme";

export interface DocumentEditorProps {
  page: Page;
  source: boolean;
  onChange(content: string): void;
  onNotice(message: string): void;
  onSave(): void;
  onPageLink(href: string): void;
}
const editorOrigins = ["*"];
const allowNavigation: NonNullable<
  ComponentProps<typeof WebView>["onShouldStartLoadWithRequest"]
> = (request) => allowEditorNavigation(request.url);
const ignoreOpenWindow = () => undefined;
/** Page-keyed by its caller: old WebView callbacks cannot target a newly selected page. */
function NativeEditorView({
  palette: suppliedPalette,
  ...props
}: DocumentEditorProps & { palette: EditorTheme }) {
  const palette = useMemo(
    () => ({
      foreground: suppliedPalette.foreground,
      muted: suppliedPalette.muted,
      background: suppliedPalette.background,
      border: suppliedPalette.border,
      highlight: suppliedPalette.highlight,
      fontFamily: suppliedPalette.fontFamily,
      monoFamily: suppliedPalette.monoFamily,
      fontSize: suppliedPalette.fontSize,
      smallSize: suppliedPalette.smallSize,
    }),
    [
      suppliedPalette.foreground,
      suppliedPalette.muted,
      suppliedPalette.background,
      suppliedPalette.border,
      suppliedPalette.highlight,
      suppliedPalette.fontFamily,
      suppliedPalette.monoFamily,
      suppliedPalette.fontSize,
      suppliedPalette.smallSize,
    ],
  );
  const [session] = useState(() => new EditorSession(randomUUID(), props.page));
  const webview = useRef<WebView>(null);
  const sourceInput = useRef<EditingTextInputHandle>(null);
  const ready = useRef(false);
  const alive = useRef(true);
  const [failed, setFailed] = useState(!editorRuntimeScript);
  const activeWebview = useRef(!failed);
  activeWebview.current = !failed;
  const [height, setHeight] = useState(420);
  const latest = useRef(props);
  latest.current = props;
  const webviewStyle = useMemo(
    () => ({ height, backgroundColor: palette.background }),
    [height, palette.background],
  );
  const html = useMemo(
    () =>
      editorRuntimeScript
        ? { html: createEditorHtml(editorRuntimeScript, editorRuntimeHash, session.session) }
        : undefined,
    [session],
  );
  const sendConfiguration = useCallback(
    () =>
      webview.current?.injectJavaScript(
        editorInjection(session.configuration(latest.current.source, palette)),
      ),
    [session, palette],
  );
  const presentation = useRef({ source: props.source, palette });
  useLayoutEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  useLayoutEffect(() => {
    const replaced = session.reconcile(props.page);
    const changed =
      presentation.current.source !== props.source || presentation.current.palette !== palette;
    presentation.current = { source: props.source, palette };
    if (failed && sourceInput.current?.getText() !== props.page.content)
      sourceInput.current?.replaceText(props.page.content);
    if (ready.current && (replaced || changed)) sendConfiguration();
  });
  useEffect(() => {
    alive.current = true;
    if (failed)
      return () => {
        alive.current = false;
      };
    const timer = setTimeout(() => {
      if (!ready.current) setFailed(true);
    }, 10000);
    return () => {
      alive.current = false;
      clearTimeout(timer);
    };
  }, [failed]);
  const changeSource = useCallback((text: string) => {
    const current = latest.current;
    const next = preserveSourceEdit(current.page.content, text);
    if (next.length <= 100000) current.onChange(next);
    else {
      sourceInput.current?.replaceText(current.page.content);
      current.onNotice("This edit exceeds 100,000 characters. (SONG_EDITOR_TOO_LARGE)");
    }
  }, []);
  const fail = useCallback(() => setFailed(true), []);
  const receive = useCallback<NonNullable<ComponentProps<typeof WebView>["onMessage"]>>(
    (event) => {
      if (!alive.current || !activeWebview.current) return;
      const replaced = session.reconcile(latest.current.page);
      if (replaced && ready.current) sendConfiguration();
      if (isEditorReady(event.nativeEvent.data, session.session)) {
        ready.current = true;
        sendConfiguration();
        return;
      }
      const message = session.accept(event.nativeEvent.data);
      if (!message) return;
      switch (message.type) {
        case "change":
          latest.current.onChange(message.content);
          break;
        case "save":
          latest.current.onSave();
          break;
        case "notice":
          latest.current.onNotice(message.message);
          break;
        case "height":
          setHeight(message.height);
          break;
        case "link":
          if (editorLinkKind(message.href) === "page") latest.current.onPageLink(message.href);
          else
            void openExternalUrl(message.href).catch(() => {
              if (alive.current)
                latest.current.onNotice("The link could not be opened. (SONG_EDITOR_LINK_FAILED)");
            });
          break;
      }
    },
    [session, sendConfiguration],
  );
  if (failed || !html)
    return (
      <View style={styles.section}>
        <Text style={styles.muted}>
          Visual editing is unavailable. Markdown source preserves this document.
          (SONG_EDITOR_UNAVAILABLE)
        </Text>
        <FormTextInput
          ref={sourceInput}
          accessibilityLabel="Page content"
          initialValue={props.page.content}
          maxLength={100000}
          multiline
          style={styles.editor}
          onChangeText={changeSource}
        />
      </View>
    );
  return (
    <WebView
      ref={webview}
      source={html}
      testID="song-native-document-editor"
      style={webviewStyle}
      // Match all origins so blocked URLs reach our deny callback, never the OS-link fallback.
      originWhitelist={editorOrigins}
      onShouldStartLoadWithRequest={allowNavigation}
      onOpenWindow={ignoreOpenWindow}
      javaScriptCanOpenWindowsAutomatically={false}
      allowFileAccess={false}
      allowFileAccessFromFileURLs={false}
      allowUniversalAccessFromFileURLs={false}
      mixedContentMode="never"
      geolocationEnabled={false}
      domStorageEnabled={false}
      sharedCookiesEnabled={false}
      thirdPartyCookiesEnabled={false}
      incognito
      cacheEnabled={false}
      mediaPlaybackRequiresUserAction
      allowsInlineMediaPlayback={false}
      dataDetectorTypes="none"
      onError={fail}
      onContentProcessDidTerminate={fail}
      onRenderProcessGone={fail}
      onMessage={receive}
    />
  );
}
export const NativeDocumentEditor: ComponentType<DocumentEditorProps> = withUnistyles(
  NativeEditorView,
  editorThemeProps,
);
