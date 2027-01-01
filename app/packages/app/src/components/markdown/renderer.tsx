// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  Fragment,
  useCallback,
  useEffect,
  memo,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import { useTranslation } from "react-i18next";
import { decodeString } from "micromark-util-decode-string";
import {
  EnrichedMarkdownText,
  type LinkPressEvent,
  type MarkdownStyle,
} from "react-native-enriched-markdown";
import { withUnistyles } from "react-native-unistyles";
import {
  useAssistantFileLinkActions,
  useAssistantFileLinkEnvironment,
  type AssistantFileLinkSource,
} from "@/assistant-file-links";
import { isSafeMarkdownLink } from "./link-safety";
import type { MarkdownPhase } from "./fence/types";
import { useStableEvent } from "@/hooks/use-stable-event";
import { useLeavePluginOverlay } from "@/plugins/overlay-leave";
import { matchCommandLink, useAgentCommandHints, type CommandHints } from "@/agent-commands";
import { useForgeShorthand } from "@/git/forge-shorthand";
import { classifyLink } from "@getpaseo/protocol/link-classification";
import { pluginOverviewUrl } from "@getpaseo/protocol/plugin-overview";
import { openExternalUrl } from "@/utils/open-external-url";
import type { MarkdownMatcherPattern } from "@/markdown-matchers/pattern";
import { useOptionalToast } from "@/contexts/toast-context";
import { AttachmentLightbox } from "@/components/attachment-lightbox";
import { useLightboxGallery } from "@/components/lightbox-gallery";
import type { Theme } from "@/styles/theme";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";
import { MARKDOWN_BLOCK_GAP } from "@/styles/density";
import { MarkdownBlockStack } from "./block-stack";
import {
  LinkMenu,
  useLinkMenuLongPress,
  type LinkMenuSubject,
  type LinkMenuWorkspace,
} from "./link-menu";
import { WEB_RENDERERS } from "./renderers";
import { createMarkdownStyles } from "./styles";
import { PENDING_MARKDOWN_IMAGE, type MarkdownDestinations } from "./source";
import {
  createStreamingMarkdownSplitter,
  createStreamingMarkdownStabilizer,
  PENDING_MARKDOWN_LINK,
  unsplitMarkdown,
} from "./streaming";
import {
  retainEphemeralMarkdownOccurrence,
  useMarkdownSource,
  type MarkdownImageContext,
} from "./images";
import { useMarkdownOccurrenceContext } from "./occurrence-context";
import { RemoteImagesNotice } from "./remote-images-notice";
import type { MarkdownRemoteImages } from "./image-source";

import { CodeFenceDocument, CodeFenceRegistryContext, useCodeFenceSegments } from "./fence";
import { HostMarkdownMatchersContext } from "./host-matchers";
import { LinkModeContext, type LinkMode } from "./link-mode";

export type { MarkdownDestinations };
export type MarkdownSoftBreaks = "break" | "join";

/** Extra links in prose, supplied by whoever renders the Markdown. Amble's own links win. */
export interface MarkdownMatchers {
  /** Recognized in this order. Pass a stable array. */
  readonly patterns: readonly MarkdownMatcherPattern[];
  /** What pressing `matchedText` does, or null when none of the matchers owns it. */
  pressFor(matchedText: string): MarkdownMatcherPress | null;
  /**
   * Replaces the static `linkVariants`, whose entry would match any text first. Absent when every
   * match looks like a link.
   */
  linkVariants?(options: MarkdownLinkVariantOptions): MarkdownLinkVariants;
}

/** `leave` closes the plugin overlay the pressed link is in, for a press that goes elsewhere. */
export type MarkdownMatcherPress = (leave: () => void) => void | Promise<void>;

export type MarkdownLinkVariants = NonNullable<MarkdownStyle["linkVariants"]>;

export interface MarkdownLinkVariantOptions {
  theme: Theme;
  /** The color of the surrounding prose. */
  proseColor: string;
  /** From the prepared Markdown source. Amble's own links keep the link look. */
  builtInLinkPattern: string;
}

const ThemedMarkdown = withUnistyles(EnrichedMarkdownText);
const MD4C_FLAGS = { latexMath: true, hardSoftBreaks: true, admonitions: true };
const JOINED_SOFT_BREAKS_MD4C_FLAGS = { ...MD4C_FLAGS, hardSoftBreaks: false };

const markdownStyle =
  ({ compact, muted, blockGap }: { compact: boolean; muted: boolean; blockGap: number }) =>
  (theme: Theme) =>
    createMarkdownStyles(theme, {
      compact,
      muted,
      blockGap,
    });
const regularCompactLayoutStyle = markdownStyle({
  compact: false,
  muted: false,
  blockGap: MARKDOWN_BLOCK_GAP.compact,
});
const regularWideLayoutStyle = markdownStyle({
  compact: false,
  muted: false,
  blockGap: MARKDOWN_BLOCK_GAP.wide,
});
const compactCompactLayoutStyle = markdownStyle({
  compact: true,
  muted: false,
  blockGap: MARKDOWN_BLOCK_GAP.compact,
});
const compactWideLayoutStyle = markdownStyle({
  compact: true,
  muted: false,
  blockGap: MARKDOWN_BLOCK_GAP.wide,
});
const compactMutedCompactLayoutStyle = markdownStyle({
  compact: true,
  muted: true,
  blockGap: MARKDOWN_BLOCK_GAP.compact,
});
const compactMutedWideLayoutStyle = markdownStyle({
  compact: true,
  muted: true,
  blockGap: MARKDOWN_BLOCK_GAP.wide,
});

function pickMarkdownStyle({
  compact,
  muted,
  isCompactLayout,
}: {
  compact: boolean;
  muted: boolean;
  isCompactLayout: boolean;
}) {
  if (!compact) return isCompactLayout ? regularCompactLayoutStyle : regularWideLayoutStyle;
  if (muted) {
    return isCompactLayout ? compactMutedCompactLayoutStyle : compactMutedWideLayoutStyle;
  }
  return isCompactLayout ? compactCompactLayoutStyle : compactWideLayoutStyle;
}

/** The caller's matchers, or else those the surface registered for this host. */
function useActiveMatchers(matchers: MarkdownMatchers | undefined, serverId: string | undefined) {
  const surface = useContext(HostMarkdownMatchersContext);
  if (matchers) return matchers;
  return surface && surface.serverId === serverId ? surface.matchers : undefined;
}

/** `style`, with its link variants replaced when a matcher draws its own. */
function useMatcherStyle(
  style: ReturnType<typeof pickMarkdownStyle>,
  matchers: MarkdownMatchers | undefined,
  builtInLinkPattern: string,
) {
  return useMemo(() => {
    if (!matchers?.linkVariants) return style;
    return (theme: Theme) => {
      const styles = style(theme);
      const linkVariants = matchers.linkVariants?.({
        theme,
        proseColor: styles.markdownStyle.paragraph.color,
        builtInLinkPattern,
      });
      return { ...styles, markdownStyle: { ...styles.markdownStyle, linkVariants } };
    };
  }, [style, matchers, builtInLinkPattern]);
}

export interface MarkdownRendererProps extends MarkdownImageContext {
  text: string;
  compact?: boolean;
  /** Muted text colour. Compact surfaces only. */
  muted?: boolean;
  selectable?: boolean;
  /** Whether `text` may still grow, because more arrives or paced text is not all shown. */
  streaming?: boolean;
  agentCommands?: boolean;
  /**
   * Which link and image destinations are allowed.
   * - `"host"` (default): host/workspace file links, host images, and web URLs.
   * - `"https"`: absolute `https://` links and images only; never reads host files or recognizes local paths.
   */
  destinations?: MarkdownDestinations;
  /** Recognize workspace forge references such as `#123` when a forge context is present. Defaults to `true`. */
  forgeShorthand?: boolean;
  /** Whether single newlines inside a paragraph break the line (`"break"`, default) or join into one line (`"join"`). */
  softBreaks?: MarkdownSoftBreaks;
  /**
   * `"block"` shows a placeholder for web images and a "Load images" control instead of
   * requesting them. Documents use it; chat keeps the default `"allow"`.
   */
  remoteImages?: MarkdownRemoteImages;
  /**
   * Matches get no link menu. Omit to use the matchers of the host's plugins, inside a
   * `PluginMarkdownSurface`.
   */
  matchers?: MarkdownMatchers;
  /** Stable occurrence identity for workspace image acquisitions across virtualization remounts. */
  occurrenceKey?: string;
}

/** All Markdown surfaces share the same engine and source adaptation. */
export const MarkdownRenderer = memo(function MarkdownRenderer(props: MarkdownRendererProps) {
  // Loading images is the person's choice for this view only; it is not remembered.
  // The consent is for the exact text shown: a changed or different document asks again.
  const [loadedText, setLoadedText] = useState<string | null>(null);
  const loadRemoteImages = useCallback(() => setLoadedText(props.text), [props.text]);
  const remoteImages = loadedText === props.text ? "allow" : (props.remoteImages ?? "allow");
  const splitRef = useRef<ReturnType<typeof createStreamingMarkdownSplitter> | null>(null);
  const [stabilizeTail] = useState(() => createStreamingMarkdownStabilizer().stabilize);
  // Head and tail are one message: an image keeps its acquisition when its block moves into the head.
  const ownOccurrence = useId();
  const occurrenceContext = useMarkdownOccurrenceContext();
  const stableOccurrence = props.occurrenceKey ?? occurrenceContext.occurrenceKey;
  const isEphemeral = stableOccurrence === undefined || occurrenceContext.ephemeral === true;
  const imageOccurrence = stableOccurrence ?? ownOccurrence;
  useEffect(
    () => (isEphemeral ? retainEphemeralMarkdownOccurrence(imageOccurrence) : undefined),
    [imageOccurrence, isEphemeral],
  );
  const Part = props.agentCommands ? CommandMarkdownPart : MarkdownPart;
  const registry = useContext(CodeFenceRegistryContext);
  // A message that never streamed is one document. One that did keeps its fences where they are,
  // so completion does not remount what the reader was using.
  if (props.streaming) splitRef.current ??= createStreamingMarkdownSplitter();
  const { head, tail } =
    splitRef.current?.(props.text, {
      fenceLanguages: registry.languages(),
      streaming: props.streaming === true,
    }) ?? unsplitMarkdown(props.text);
  // Every part has the message's phase, also a closed one whose own text no longer streams.
  const messagePhase: MarkdownPhase = props.streaming ? "streaming" : "complete";
  const partProps = {
    messagePhase,
    ...props,
    remoteImages,
    onLoadRemoteImages: props.remoteImages === "block" ? loadRemoteImages : undefined,
    imageOccurrence,
    ephemeralOccurrence: isEphemeral,
  };
  // The parts and the tail are one list of children. Sealed head parts keep their text, so they
  // do not render again.
  const parts = head.map((part) => (
    <Part key={part.key} {...partProps} text={part.text} streaming={false} />
  ));
  // Without a head, the whole message is the first part.
  if (tail && head.length === 0) parts.push(<Part key={tail.key} {...partProps} />);
  // A head part and the tail after it are one list of children, so a key keeps its view.
  const stableTail = tail && head.length > 0 ? stabilizeTail(tail.text) : "";
  if (tail && stableTail.trim().length > 0) {
    parts.push(
      <Part
        key={tail.key}
        {...partProps}
        text={stableTail}
        revealedText={props.text}
        streaming
        preStabilized
      />,
    );
  }
  return <MarkdownBlockStack>{parts}</MarkdownBlockStack>;
});

interface MarkdownPartProps extends MarkdownRendererProps {
  /** The phase of the whole message. `streaming` is about this part's own text. */
  messagePhase: MarkdownPhase;
  preStabilized?: boolean;
  /** The message as it has arrived, for a part whose `text` was stabilized. */
  revealedText?: string;
  /** Identity of the message's image acquisitions, shared by its parts. */
  imageOccurrence: string;
  onLoadRemoteImages?: () => void;
  ephemeralOccurrence?: boolean;
}

const CommandMarkdownPart = memo(function CommandMarkdownPart(props: MarkdownPartProps) {
  const commandHints = useAgentCommandHints();
  return <MarkdownPart {...props} commandHints={commandHints} />;
});

type ReadMarkdownLink =
  | { kind: "web"; url: string }
  | { kind: "command"; command: string }
  | { kind: "source"; source: AssistantFileLinkSource }
  | { kind: "matcher"; press: MarkdownMatcherPress }
  | { kind: "inert" };

function linkModeOf({ kind }: ReadMarkdownLink): LinkMode {
  if (kind === "inert") return "inert";
  return kind === "matcher" || kind === "command" ? "press" : "navigate";
}

/** The text view, with the link menu's native gestures. */
function MarkdownText(props: ComponentProps<typeof ThemedMarkdown> & { markdown: string }) {
  const linkMenuGestures = useLinkMenuLongPress(props.markdown);
  return <ThemedMarkdown {...props} {...linkMenuGestures} />;
}

function resolveHostImageContext(
  destinations: MarkdownDestinations,
  imageContext: MarkdownImageContext,
  environment: ReturnType<typeof useAssistantFileLinkEnvironment>,
): MarkdownImageContext {
  if (destinations === "https") return {};
  const environmentMatchesHost =
    !imageContext.serverId || imageContext.serverId === environment.serverId;
  const client =
    imageContext.client ??
    (environmentMatchesHost && environment.client?.readFileConditional
      ? {
          readFileConditional: environment.client.readFileConditional.bind(environment.client),
        }
      : undefined);
  return {
    workspaceRoot: environmentMatchesHost ? environment.workspaceRoot : undefined,
    serverId: environment.serverId,
    ...imageContext,
    client,
  };
}

function resolveLinkMenuWorkspace(
  environment: ReturnType<typeof useAssistantFileLinkEnvironment>,
  httpsOnly: boolean,
): LinkMenuWorkspace | null {
  if (httpsOnly || !environment.workspaceRoot) return null;
  if (environment.workspace) {
    return { workspace: environment.workspace, workspaceRoot: environment.workspaceRoot };
  }
  if (!environment.serverId) return null;
  return {
    workspace: null,
    serverId: environment.serverId,
    workspaceRoot: environment.workspaceRoot,
  };
}

const MarkdownPart = memo(function MarkdownPart({
  text,
  compact = false,
  muted = false,
  selectable = true,
  streaming = false,
  messagePhase,
  preStabilized = false,
  agentCommands: _agentCommands,
  destinations = "host",
  forgeShorthand = true,
  softBreaks = "break",
  remoteImages = "allow",
  onLoadRemoteImages,
  matchers,
  revealedText,
  commandHints = null,
  occurrenceKey: _occurrenceKey,
  imageOccurrence,
  ephemeralOccurrence,
  ...imageContext
}: MarkdownPartProps & { commandHints?: CommandHints | null }) {
  const httpsOnly = destinations === "https";
  const environment = useAssistantFileLinkEnvironment();
  const actions = useAssistantFileLinkActions();
  const workspaceForgeShorthand = useForgeShorthand();
  const activeForgeShorthand = forgeShorthand ? workspaceForgeShorthand : null;
  const serverId = imageContext.serverId ?? environment.serverId;
  const activeMatchers = useActiveMatchers(matchers, serverId);
  const stabilizerRef = useRef<ReturnType<typeof createStreamingMarkdownStabilizer> | null>(null);
  const stabilizedText = useMemo(() => {
    if (!streaming || preStabilized) return text;
    return (stabilizerRef.current ??= createStreamingMarkdownStabilizer()).stabilize(text);
  }, [streaming, preStabilized, text]);
  const { t } = useTranslation();
  const {
    markdown,
    imageSources,
    linkRecognition,
    linkSource,
    isBuiltInLink,
    builtInLinkPattern,
    blockedRemoteImageCount,
  } = useMarkdownSource(
    stabilizedText,
    {
      ...resolveHostImageContext(destinations, imageContext, environment),
      remoteImages,
      blockedImageLabel: t("documentTools.remoteImages.blockedLabel"),
    },
    {
      commandNames: commandHints?.names,
      forgeReferencePattern: activeForgeShorthand?.pattern,
      destinations,
      matcherPatterns: activeMatchers?.patterns,
    },
    imageOccurrence,
    ephemeralOccurrence ? { ephemeral: true } : undefined,
  );
  const toast = useOptionalToast();
  // The pressed picture, and the reply's other pictures to move to.
  const [pressedImage, setPressedImage] = useState<string | null>(null);
  const pictures = useMemo(() => {
    const loaded = Object.keys(imageSources);
    const urls = pressedImage === null || loaded.includes(pressedImage) ? loaded : [pressedImage];
    return urls.map((uri) => ({ type: "uri" as const, uri }));
  }, [imageSources, pressedImage]);
  const viewer = useLightboxGallery(pictures);
  // Read where the link is drawn: an overlay can open inside the surface that owns the matchers.
  const leaveOverlay = useLeavePluginOverlay();
  // A match at the end of a live reply may still be arriving: `ENG-4`, then `ENG-412`. A match
  // is rendered text, so it is compared with the source's escapes and references decoded.
  const arriving = useMemo(
    () => (streaming && activeMatchers ? decodeString(revealedText ?? text) : null),
    [streaming, activeMatchers, revealedText, text],
  );
  // What a link is, for presenting it, pressing it and its menu alike. A new function whenever
  // an answer can change, so that Web links are drawn again.
  const readLink = useCallback(
    ({ url, sourceType }: LinkPressEvent): ReadMarkdownLink => {
      // Executable URL schemes never reach native dispatch or a menu.
      if (!isSafeMarkdownLink(url)) return { kind: "inert" };
      if (streaming && url === PENDING_MARKDOWN_LINK) return { kind: "inert" };
      const command = commandHints && matchCommandLink(url, sourceType, commandHints.names);
      if (command) return { kind: "command", command };
      const forgeUrl = sourceType === "text" ? activeForgeShorthand?.resolve(url) : null;
      if (forgeUrl) return { kind: "web", url: forgeUrl };
      const matcherPress =
        activeMatchers && sourceType === "text" && !isBuiltInLink(url)
          ? activeMatchers.pressFor(url)
          : null;
      if (matcherPress) {
        if (arriving?.endsWith(url)) return { kind: "inert" };
        return { kind: "matcher", press: matcherPress };
      }
      if (httpsOnly) {
        // The parser still autolinks bare http, www and email text; only https links open.
        const safe = pluginOverviewUrl(url);
        return safe ? { kind: "web", url: safe } : { kind: "inert" };
      }
      return { kind: "source", source: linkSource(url, sourceType) };
    },
    [
      streaming,
      commandHints,
      activeForgeShorthand,
      activeMatchers,
      isBuiltInLink,
      arriving,
      httpsOnly,
      linkSource,
    ],
  );
  const linkMode = useCallback((link: LinkPressEvent) => linkModeOf(readLink(link)), [readLink]);
  const pressLink = useStableEvent((event: LinkPressEvent) => {
    const link = readLink(event);
    if (link.kind === "web") {
      void openExternalUrl(link.url).catch((error) => {
        console.warn("[MarkdownRenderer] Failed to open external URL", error);
        toast?.error(t("workspace.linkActions.openFailed"));
      });
    } else if (link.kind === "command") {
      commandHints?.insert(link.command);
    } else if (link.kind === "source") {
      actions.open(link.source, "preferred");
    } else if (link.kind === "matcher") {
      // Pressed synchronously, so the matcher can still open a browser tab.
      void (async () => link.press(leaveOverlay))().catch((error) => {
        console.warn("[MarkdownRenderer] Markdown matcher press failed", error);
        toast?.error(error instanceof Error ? error.message : String(error));
      });
    }
  });
  const describeLink = useStableEvent((pressed: LinkPressEvent): LinkMenuSubject | null => {
    const link = readLink(pressed);
    const linkWorkspace = resolveLinkMenuWorkspace(environment, httpsOnly);
    const describeUrl = (url: string): LinkMenuSubject | null => {
      const classified = classifyLink(url);
      if (classified.kind === "block") return null;
      return {
        kind: "link",
        linkKind: classified.kind,
        url: classified.url,
        workspace: linkWorkspace,
      };
    };
    if (link.kind === "web") return describeUrl(link.url);
    if (link.kind !== "source") return null;
    const inspection = actions.inspect(link.source);
    if (inspection?.kind === "url") return describeUrl(inspection.url);
    if (!inspection || !linkWorkspace) return null;
    return { kind: "path", source: link.source, inspection, workspace: linkWorkspace };
  });
  const pressImage = useStableEvent(({ url }: { url: string }) => {
    if (url === PENDING_MARKDOWN_IMAGE) return;
    setPressedImage(url);
    viewer.open(Math.max(0, Object.keys(imageSources).indexOf(url)));
  });
  const isCompactLayout = useIsCompactFormFactor();
  const textStyle = useMatcherStyle(
    pickMarkdownStyle({ compact, muted, isCompactLayout }),
    activeMatchers,
    builtInLinkPattern,
  );
  const segments = useCodeFenceSegments({ markdown, streaming, messagePhase });
  return (
    <>
      <LinkModeContext.Provider value={linkMode}>
        {onLoadRemoteImages && blockedRemoteImageCount > 0 ? (
          <RemoteImagesNotice count={blockedRemoteImageCount} onLoad={onLoadRemoteImages} />
        ) : null}
        <CodeFenceDocument markdown={markdown} streaming={streaming} messagePhase={messagePhase}>
          <LinkMenu describeLink={describeLink}>
            <MarkdownBlockStack imageSources={imageSources}>
              {segments.map((segment) =>
                segment.kind === "fence" ? (
                  <Fragment key={segment.key}>{segment.element}</Fragment>
                ) : (
                  <MarkdownText
                    key={segment.key}
                    markdown={segment.source}
                    uniProps={textStyle}
                    flavor="github"
                    selectable={selectable}
                    md4cFlags={softBreaks === "join" ? JOINED_SOFT_BREAKS_MD4C_FLAGS : MD4C_FLAGS}
                    linkRecognition={linkRecognition}
                    enableTaskListItemToggle={false}
                    enableLinkPreview={false}
                    enableBlockContextMenu={false}
                    // JS reveal owns pacing; native fade animation is a separate experiment.
                    streamingAnimation={false}
                    onLinkPress={pressLink}
                    onImagePress={pressImage}
                    renderers={isWeb ? WEB_RENDERERS : undefined}
                  />
                ),
              )}
            </MarkdownBlockStack>
          </LinkMenu>
        </CodeFenceDocument>
      </LinkModeContext.Provider>
      {viewer.source ? (
        <AttachmentLightbox
          source={viewer.source}
          gallery={viewer.gallery}
          onClose={viewer.close}
        />
      ) : null}
    </>
  );
});
