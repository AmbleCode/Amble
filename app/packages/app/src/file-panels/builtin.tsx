// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useWorkspace, useFileUrl } from "@getpaseo/plugin/client";
import type { BuiltinFilePanelProps } from "./panels";
import { useCallback, useMemo, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Images from "lucide-react-native/icons/images";
import { resolveFilePreviewReadTarget } from "@/file-explorer/preview-target";
import { FolderPictures } from "./image-folder";
import { StyleSheet } from "react-native-unistyles";
import { ZoomableImage } from "@/components/zoomable-viewport/image";
import { useSessionStore } from "@/stores/session-store";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useAppVisible } from "@/hooks/use-app-visible";
import { FILE_UPLOAD_MAX_BYTES } from "@/attachments/upload-limit";
import { UploadAudioPlayer } from "@/features/agent-session/agent-artifacts/upload-audio-player";
import { PdfFilePane } from "@/file-pane/pdf-preview";
import { VideoFilePane } from "@/features/file-previews/local-video-preview/panel";
import { FileReaderPane, FileReaderWithSource } from "@/features/file-previews/file-readers";
import {
  SpreadsheetFilePane,
  SpreadsheetWithSource,
} from "@/features/file-previews/spreadsheet-preview";
import { QuoteAndAskSelection } from "@/features/documents/quote-and-ask";
import { MarkdownPreviewFind } from "./markdown-preview/find";
import { FileHtmlPreview } from "./html-preview";
import { FilePanelLoading } from "./loading";
import { FileMarkdownPreview } from "./markdown-preview";
import { MarkdownExportMenu } from "./markdown-preview/export-menu";
import { TextFilePanel, type TextFilePreviewProps } from "./source/panel";
import type { RenderingFilePanel, SourceFilePanel } from "./catalog";

/** Lets a passage selected in a text file or its rendered Markdown start a side chat about it. */
function QuoteAndAskTextPanel({
  params,
  workspaceId,
  host,
  children,
}: BuiltinFilePanelProps & { children: ReactElement }) {
  return (
    <QuoteAndAskSelection serverId={host.id} workspaceId={workspaceId} path={params.path}>
      {children}
    </QuoteAndAskSelection>
  );
}

/** Source: the text file panel with no Preview, for text files no other built-in panel claims. */
function SourcePanel(props: BuiltinFilePanelProps) {
  return (
    <QuoteAndAskTextPanel {...props}>
      <TextFilePanel {...props} />
    </QuoteAndAskTextPanel>
  );
}

/** Markdown: the text file panel with the rendered document as its Preview. */
function MarkdownPanel(props: BuiltinFilePanelProps) {
  return (
    <QuoteAndAskTextPanel {...props}>
      <TextFilePanel {...props} preview={MarkdownPreview} previewActions={MarkdownExportMenu} />
    </QuoteAndAskTextPanel>
  );
}

/** HTML: the text file panel with the sandboxed page as its Preview. */
function HtmlPanel(props: BuiltinFilePanelProps) {
  return <TextFilePanel {...props} preview={HtmlPreview} />;
}

/** Shows Loading until the rendered Markdown has laid out once; later edits keep the content. */
function MarkdownPreview({ text, params, workspaceId, host }: TextFilePreviewProps) {
  const client = useSessionStore((state) => state.sessions[host.id]?.client ?? null);
  const workspaceRoot = useWorkspace(workspaceId, (workspace) => workspace.directory);
  const [rendered, setRendered] = useState(false);
  const handleLayout = useCallback(() => setRendered(true), []);
  return (
    <MarkdownPreviewFind>
      <View style={styles.container}>
        <ScrollView style={styles.container} showsVerticalScrollIndicator>
          <View onLayout={handleLayout}>
            <FileMarkdownPreview
              source={text}
              filePath={params.path}
              workspaceRoot={workspaceRoot ?? ""}
              client={client}
              serverId={host.id}
            />
          </View>
        </ScrollView>
        {rendered ? null : <FilePanelLoading />}
      </View>
    </MarkdownPreviewFind>
  );
}

/** The page owns its scrolling, so there is no ScrollView around it. */
function HtmlPreview({ text }: TextFilePreviewProps) {
  return (
    <View style={styles.container}>
      <FileHtmlPreview html={text} testID="file-html-preview" />
    </View>
  );
}

function ImagePanel({ file, params, workspaceId, host }: BuiltinFilePanelProps) {
  const url = useFileUrl(file);
  const { t } = useTranslation();
  const workspaceRoot = useSessionStore(
    (state) => state.sessions[host.id]?.workspaces.get(workspaceId)?.workspaceDirectory,
  );
  const target = useMemo(
    () => resolveFilePreviewReadTarget({ path: params.path, workspaceRoot: workspaceRoot ?? "" }),
    [params.path, workspaceRoot],
  );
  const [browsing, setBrowsing] = useState(false);
  const stopBrowsing = useCallback(() => setBrowsing(false), []);
  const actions = useMemo(
    () => [
      {
        icon: Images,
        label: t("Pictures in this folder"),
        onPress: () => setBrowsing(true),
        testID: "image-folder-pictures",
      },
    ],
    [t],
  );
  if (url.status === "loading") return <FilePanelLoading />;
  if (url.status === "error") return <FilePanelError message={url.error.message} />;
  return (
    <>
      <ZoomableImage
        uri={url.url}
        actions={target ? actions : undefined}
        testID="image-file-preview"
      />
      {browsing && target ? (
        <FolderPictures
          serverId={host.id}
          cwd={target.cwd}
          path={target.path}
          onClose={stopBrowsing}
        />
      ) : null}
    </>
  );
}

/**
 * Audio: the file's bytes over the session connection, played by the attachment player. The
 * idea of a file-tab audio viewer is from WGeorgezzzz/paseo-media-studio (MIT); no code copied.
 * Owner approved 2026-12-30.
 */
function AudioPanel({ file }: BuiltinFilePanelProps) {
  const { t } = useTranslation();
  // As with video, a hidden tab or app stops playback.
  const isActive = useRetainedPanelActive();
  const isVisible = useAppVisible();
  if (!isActive || !isVisible) return null;
  // The whole file is held in memory to play it.
  if (file.size > FILE_UPLOAD_MAX_BYTES) {
    return <FilePanelError message={t("panels.file.tooLargeToDisplay")} />;
  }
  return <AudioFile file={file} />;
}

function AudioFile({ file }: Pick<BuiltinFilePanelProps, "file">) {
  const url = useFileUrl(file);
  if (url.status === "loading") return <FilePanelLoading />;
  if (url.status === "error") return <FilePanelError message={url.error.message} />;
  return (
    <View style={styles.centerState} testID="audio-file-preview">
      <UploadAudioPlayer uri={url.url} />
    </View>
  );
}

/** PDF: Amble's pane reads and renders the bytes itself; they never enter the source editor. */
function PdfPanel({ params, workspaceId, host }: BuiltinFilePanelProps) {
  // The pane reads under the workspace directory the session already holds.
  const workspaceRoot = useSessionStore(
    (state) => state.sessions[host.id]?.workspaces.get(workspaceId)?.workspaceDirectory,
  );
  return <PdfFilePane serverId={host.id} workspaceRoot={workspaceRoot ?? ""} location={params} />;
}

function VideoPanel({ params, workspaceId, host }: BuiltinFilePanelProps) {
  const workspaceRoot = useSessionStore(
    (state) => state.sessions[host.id]?.workspaces.get(workspaceId)?.workspaceDirectory,
  );
  return (
    <VideoFilePane serverId={host.id} workspaceRoot={workspaceRoot ?? ""} path={params.path} />
  );
}

/**
 * Office, Apple, EPUB and archive readers share the bounded live-file pane and its reader chrome. RTF is
 * text, so it keeps the source editor beside its Preview.
 */
function DocumentReaderPanel(props: BuiltinFilePanelProps) {
  const { file, params, workspaceId, host } = props;
  const workspaceRoot = useSessionStore(
    (state) => state.sessions[host.id]?.workspaces.get(workspaceId)?.workspaceDirectory,
  );
  if (file.extension === "rtf") return <RtfReaderPanel {...props} />;
  return (
    <FileReaderPane serverId={host.id} workspaceRoot={workspaceRoot ?? ""} location={params} />
  );
}

/** RTF: the document reader as Preview and the source editor as Source, both kept mounted. */
function RtfReaderPanel(props: BuiltinFilePanelProps) {
  const { params, revision, workspaceId, host } = props;
  const workspaceRoot = useSessionStore(
    (state) => state.sessions[host.id]?.workspaces.get(workspaceId)?.workspaceDirectory,
  );
  const source = useMemo(() => <TextFilePanel {...props} />, [props]);
  return (
    <FileReaderWithSource
      serverId={host.id}
      workspaceRoot={workspaceRoot ?? ""}
      location={params}
      navigationRevision={revision}
      source={source}
    />
  );
}

/** Spreadsheets keep their own workbook reader, editing and Preview/Source owners. */
function SpreadsheetPanel(props: BuiltinFilePanelProps) {
  const { file, params, revision, workspaceId, host } = props;
  const workspaceRoot = useSessionStore(
    (state) => state.sessions[host.id]?.workspaces.get(workspaceId)?.workspaceDirectory,
  );
  if (file.extension === "csv" || file.extension === "tsv") {
    return (
      <SpreadsheetWithSource
        serverId={host.id}
        workspaceRoot={workspaceRoot ?? ""}
        location={params}
        navigationRevision={revision}
      >
        <TextFilePanel {...props} />
      </SpreadsheetWithSource>
    );
  }
  return (
    <SpreadsheetFilePane serverId={host.id} workspaceRoot={workspaceRoot ?? ""} location={params} />
  );
}

function FilePanelError({ message }: { message: string }) {
  return (
    <View style={styles.centerState}>
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

const components = {
  "builtin:markdown": MarkdownPanel,
  "builtin:html": HtmlPanel,
  "builtin:image": ImagePanel,
  "builtin:pdf": PdfPanel,
  "builtin:video": VideoPanel,
  "builtin:audio": AudioPanel,
  "builtin:office": DocumentReaderPanel,
  "builtin:apple": DocumentReaderPanel,
  "builtin:ebook": DocumentReaderPanel,
  "builtin:archive": DocumentReaderPanel,
  "builtin:spreadsheet": SpreadsheetPanel,
  "builtin:source": SourcePanel,
};

export function BuiltinFilePanelView({
  panel,
  ...props
}: BuiltinFilePanelProps & { panel: RenderingFilePanel | SourceFilePanel }) {
  const Component = components[panel.id];
  return <Component {...props} />;
}

const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, minHeight: 0 },
  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing[4],
  },
  errorText: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
}));
