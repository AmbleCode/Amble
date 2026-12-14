// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useMemo, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import {
  Platform,
  StatusBar,
  Text,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { isNative, isWeb } from "@/constants/platform";
import { MarkdownTextSpan } from "@/components/markdown-text";
import { MarkdownLinkText } from "@/components/markdown/link-text";
import { ContextMenu, ContextMenuTrigger, useContextMenu } from "@/components/ui/context-menu";
import { useStableEvent } from "@/hooks/use-stable-event";
import { AssistantLinkPressProvider, type AssistantLinkPress } from "./link-press-context";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CODE_SURFACE_DATASET } from "@/styles/code-surface";
import { markdownCopyDataSet } from "@/assistant-selection-copy/markup";
import { AssistantFileLinkActionsMenu } from "./actions-menu";
import { AssistantExternalLinkActionsMenu } from "./external-actions-menu";
import { useAssistantFileLinkResolverContext } from "./provider";
import { classifyForResolution, type AssistantFileLinkSource } from "./resolver";
import { formatFileLinkTooltipPath } from "./tooltip-path";
import { useFileLink } from "./use-file-link";

interface AssistantMarkdownLinkProps {
  source: AssistantFileLinkSource;
  style: StyleProp<TextStyle>;
  monoSurface?: boolean;
  /** Keep a plain Text paragraph inline, with one focusable anchor on web. */
  inlineText?: boolean;
  /**
   * Shared-renderer hook: called first, and a `false` return means the caller already
   * handled the link so the resolver must not open it again.
   */
  onLinkPress?: (href: string) => boolean;
  children: ReactNode;
}

const MARKDOWN_CODE_LINK_DATASET = {
  ...CODE_SURFACE_DATASET,
  ...markdownCopyDataSet.code,
} as const;

export function AssistantMarkdownLink({
  source,
  style,
  monoSurface,
  inlineText,
  onLinkPress,
  children,
}: AssistantMarkdownLinkProps) {
  // The menu root is a context provider only; it draws nothing until its trigger opens it.
  // Wrapping every link (even external ones, which render no trigger or items) keeps the
  // hook order in the body stable.
  return (
    <ContextMenu>
      <AssistantMarkdownLinkContent
        source={source}
        style={style}
        monoSurface={monoSurface}
        inlineText={inlineText}
        onLinkPress={onLinkPress}
      >
        {children}
      </AssistantMarkdownLinkContent>
    </ContextMenu>
  );
}

function AssistantMarkdownLinkContent({
  source,
  style,
  monoSurface,
  inlineText,
  onLinkPress,
  children,
}: AssistantMarkdownLinkProps) {
  const { target, canResolveFile, onHoverIn, onPress, open } = useFileLink(source);
  const handlePress = useStableEvent(() => {
    if (onLinkPress?.(source.href) === false) {
      return;
    }
    onPress();
  });
  const handleAnchorPress = useStableEvent((event: MouseEvent<HTMLAnchorElement>) => {
    event.stopPropagation();
    handlePress();
  });
  const { configRef } = useAssistantFileLinkResolverContext();
  const workspaceRoot = configRef.current.workspaceRoot;
  const documentPath = configRef.current.documentPath;
  const openUrlInApp = configRef.current.openUrlInApp;
  const menu = useContextMenu();
  const externalUrl = useMemo(() => {
    const resolution = classifyForResolution(source, { workspaceRoot, documentPath });
    return resolution.kind === "resolved" && resolution.value.kind === "external"
      ? resolution.value.url
      : null;
  }, [source, workspaceRoot, documentPath]);
  const tooltipPath = useMemo(
    () => (target ? formatFileLinkTooltipPath({ target, workspaceRoot }) : null),
    [target, workspaceRoot],
  );

  // Native long press opens the menu itself, because the link cannot be wrapped in a
  // trigger View without breaking the paragraph's text composition (see the iOS note below).
  const handleLongPress = useStableEvent((event: GestureResponderEvent) => {
    if (!canResolveFile && !externalUrl) {
      return;
    }
    // Phones have no hover event to resolve an ambiguous filename before its menu opens.
    onHoverIn();
    const { pageX, pageY } = event.nativeEvent;
    const statusBarHeight = Platform.OS === "android" ? (StatusBar.currentHeight ?? 0) : 0;
    menu.setAnchorRect({ x: pageX, y: pageY + statusBarHeight, width: 0, height: 0 });
    menu.setOpen(true);
  });

  const hasMenu = canResolveFile || externalUrl !== null;
  const linkPress = useMemo<AssistantLinkPress>(
    () => ({
      onPress: handlePress,
      onLongPress: hasMenu ? handleLongPress : undefined,
      accessibilityRole: "link",
    }),
    [handlePress, hasMenu, handleLongPress],
  );
  // Mounted only while open. The surface teleports itself on web and native, but the link
  // lives inside the paragraph's text composition, and an inline link is the one place where
  // an always-mounted surface is most likely to disturb it. The cost is the close animation.
  let actionsMenu: ReactNode = null;
  if (menu.open) {
    if (canResolveFile) {
      actionsMenu = <AssistantFileLinkActionsMenu source={source} target={target} open={open} />;
    } else if (externalUrl) {
      actionsMenu = (
        <AssistantExternalLinkActionsMenu
          url={externalUrl}
          openUrlInApp={openUrlInApp}
          onOpen={handlePress}
        />
      );
    }
  }
  const unwrapForMarkdownCopy = source.sourceType === "inline-code" || source.markup === "linkify";

  if (isNative) {
    // Prompt paragraphs already own a native Text layout; their links must stay
    // nested Text. Markdown paragraphs use the selectable span described below.
    // Must be a MarkdownTextSpan, not a plain <Text>: on iOS the link renders
    // inside the paragraph's native UITextView, and a plain <Text> nested there
    // is not hoisted into a UITextViewChild, so its text is silently dropped
    // (the link disappears). The span composes correctly and stays selectable.
    //
    // Tap-to-open: react-native-uitextview only wires onPress onto the *string*
    // children it turns into RNUITextViewChild nodes — the element children that
    // markdown emits for link text pass through untouched, so an onPress placed
    // here never reaches a tappable native node. We thread it down through
    // AssistantLinkPressProvider so each leaf text span re-attaches it to its
    // own string children, where the native tap recognizer can find it. iOS
    // only: Android forwards onPress through nested <Text> already, and web uses
    // the <a> path below. Long press rides the same channel.
    const LinkText = inlineText ? Text : MarkdownTextSpan;
    const span = (
      <LinkText
        accessibilityRole="link"
        monoSurface={monoSurface}
        onPress={handlePress}
        onLongPress={hasMenu ? handleLongPress : undefined}
        style={style}
      >
        {children}
      </LinkText>
    );
    return (
      <>
        <FileLinkHoverTooltip filePath={tooltipPath}>
          {Platform.OS === "ios" ? (
            <AssistantLinkPressProvider value={linkPress}>{span}</AssistantLinkPressProvider>
          ) : (
            span
          )}
        </FileLinkHoverTooltip>
        {actionsMenu}
      </>
    );
  }

  const anchor = (
    <a
      {...(unwrapForMarkdownCopy ? { "data-paseo-markdown-unwrap": "true" } : {})}
      href={source.href}
      title={source.title}
      onClickCapture={preventAnchorNavigation}
      onAuxClickCapture={preventAnchorNavigation}
      style={inlineText ? INLINE_LINK_ANCHOR_STYLE : LINK_ANCHOR_STYLE}
      onClick={handleAnchorPress}
      onMouseEnter={onHoverIn}
      onFocus={onHoverIn}
    >
      {inlineText ? (
        <Text style={style}>{children}</Text>
      ) : (
        <MarkdownLinkText
          dataSet={monoSurface ? MARKDOWN_CODE_LINK_DATASET : undefined}
          style={style}
          onPress={handlePress}
          onHoverIn={onHoverIn}
          anchorChild
        >
          {children}
        </MarkdownLinkText>
      )}
    </a>
  );

  return (
    <>
      <FileLinkHoverTooltip filePath={tooltipPath} inlineText={inlineText}>
        {hasMenu ? (
          <ContextMenuTrigger contextOnly style={CONTEXT_MENU_TRIGGER_STYLE}>
            {anchor}
          </ContextMenuTrigger>
        ) : (
          anchor
        )}
      </FileLinkHoverTooltip>
      {actionsMenu}
    </>
  );
}

interface AssistantMarkdownCodeLinkProps {
  source: AssistantFileLinkSource;
  inheritedStyles: TextStyle;
  codeInlineStyle: TextStyle;
  linkStyle: TextStyle;
  children: ReactNode;
}

export function AssistantMarkdownCodeLink({
  source,
  inheritedStyles,
  codeInlineStyle,
  linkStyle,
  children,
}: AssistantMarkdownCodeLinkProps) {
  const style = useMemo(
    () => [inheritedStyles, codeInlineStyle, linkStyle],
    [inheritedStyles, codeInlineStyle, linkStyle],
  );
  return (
    <AssistantMarkdownLink source={source} style={style} monoSurface>
      {children}
    </AssistantMarkdownLink>
  );
}

interface AssistantInlineCodePathLinkProps {
  content: string;
  inheritedStyles: TextStyle;
  codeInlineStyle: TextStyle;
  linkStyle: TextStyle;
}

export function AssistantInlineCodePathLink({
  content,
  inheritedStyles,
  codeInlineStyle,
  linkStyle,
}: AssistantInlineCodePathLinkProps) {
  const source = useMemo<AssistantFileLinkSource>(
    () => ({
      href: content,
      text: content,
      sourceType: "inline-code",
    }),
    [content],
  );

  return (
    <AssistantMarkdownCodeLink
      source={source}
      inheritedStyles={inheritedStyles}
      codeInlineStyle={codeInlineStyle}
      linkStyle={linkStyle}
    >
      {content}
    </AssistantMarkdownCodeLink>
  );
}

const CONTEXT_MENU_TRIGGER_STYLE: ViewStyle = {
  // RN doesn't type "contents" but RN-web honors it, so the right-click target stays out
  // of the inline layout and the anchor keeps laying out as a direct child of the paragraph.
  display: "contents" as ViewStyle["display"],
};

const FILE_LINK_TOOLTIP_TRIGGER_STYLE: ViewStyle = {
  // RN doesn't type "inline-flex" but RN-web honors it at runtime, which keeps
  // the tooltip wrapper from breaking inline link flow.
  display: "inline-flex" as ViewStyle["display"],
};

const INLINE_TEXT_TOOLTIP_TRIGGER_STYLE: ViewStyle = {
  // A flex wrapper turns the anchor into a block, so selected plain text would copy with a
  // line break around every link.
  display: "inline" as ViewStyle["display"],
};

function FileLinkHoverTooltip({
  filePath,
  inlineText,
  children,
}: {
  filePath: string | null;
  inlineText?: boolean;
  children: ReactNode;
}) {
  if (!isWeb) {
    return children;
  }
  return (
    <Tooltip delayDuration={400}>
      <TooltipTrigger asChild>
        <View
          style={inlineText ? INLINE_TEXT_TOOLTIP_TRIGGER_STYLE : FILE_LINK_TOOLTIP_TRIGGER_STYLE}
        >
          {children}
        </View>
      </TooltipTrigger>
      {filePath ? (
        <TooltipContent side="top" align="start" maxWidth={520}>
          <Text selectable={false} style={styles.tooltipPath}>
            {filePath}
          </Text>
        </TooltipContent>
      ) : null}
    </Tooltip>
  );
}

const LINK_ANCHOR_STYLE: CSSProperties = {
  display: "inline",
  color: "inherit",
  textDecoration: "none",
};
const INLINE_LINK_ANCHOR_STYLE: CSSProperties = { ...LINK_ANCHOR_STYLE, display: "inline" };

function preventAnchorNavigation(event: MouseEvent<HTMLAnchorElement>): void {
  event.preventDefault();
}

const styles = StyleSheet.create((theme) => ({
  tooltipPath: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.normal,
  },
}));
