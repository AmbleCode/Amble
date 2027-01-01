// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type {
  PluginHostProps,
  PluginOpenScreenInput,
  PluginPopoverProps,
  PluginScreenLocation,
  PluginSidebarItemProps,
} from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { useGlobalSearchParams, usePathname } from "expo-router";
import { useCallback, useMemo, useRef, useState, type ComponentType, type RefObject } from "react";
import { View } from "react-native";
import { withUnistyles } from "react-native-unistyles";
import {
  SidebarPopoverRoot,
  SidebarPopoverSurface,
  useSidebarPopoverAnchor,
} from "@/components/sidebar/sidebar-popover";
import { MenuContextProvider, useEnclosingMenu, type MenuContextValue } from "@/components/ui/menu";
import { MarkdownOccurrenceContext } from "@/components/markdown/occurrence-context";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useToast } from "@/contexts/toast-context";
import { useHosts } from "@/runtime/host-runtime";
import type { Theme } from "@/styles/theme";
import { createPluginClientStateSource } from "../client-state/source";
import { openPluginScreen, usePluginNavigate } from "../navigation";
import {
  PluginEnvironmentProvider,
  PluginPopoverContent,
  type PluginEnvironment,
} from "../popover";
import { hostIdFromPathname } from "../routes";
import {
  selectPluginSidebarTarget,
  type PluginFooterSidebarGroup,
  type PluginSidebarGroup,
  type PluginSidebarTarget,
} from "../sidebar-groups";
import { currentPluginScreen } from "../surface-contribution";
import { SurfaceErrorBoundary } from "../surface-error-boundary";
import { toPluginTheme } from "../theme";
import type { PluginSidebarSection } from "../types";
import {
  SidebarItemFrameContext,
  type SidebarItemFrame,
  type SidebarItemPresentation,
} from "./frame";
import { LegacyPluginSidebarRow } from "./legacy";
import { resolvePluginPlatform } from "../platform";
import { PluginOverlayLeaveProvider } from "../overlay-leave";

export { SidebarRow, SidebarSeparator } from "./kit";

type PopoverContent = ComponentType<PluginPopoverProps>;

const pluginThemeMapping = (theme: Theme) => ({ theme: toPluginTheme(theme) });

type PluginItemGroup = Extract<PluginSidebarGroup, { kind: "item" }> | PluginFooterSidebarGroup;

function renderNothing() {
  return null;
}

interface PluginSidebarItemEntryProps {
  group: PluginSidebarGroup | PluginFooterSidebarGroup;
  section: PluginSidebarSection;
  /** Anchors a popover opened by an item that renders no kit component. */
  fallbackAnchorRef: RefObject<View | null>;
  onBeforeNavigate?: () => void;
  /** Called when an item drawn as an icon turns out to need rows. */
  onNeedsRows?: () => void;
  /** How its kit rows draw. A header item draws as rows and a footer item inline by default. */
  presentation?: SidebarItemPresentation;
}

type PluginSidebarItemHostProps = Omit<PluginSidebarItemEntryProps, "group"> & {
  group: PluginItemGroup;
};

/**
 * One plugin sidebar item. Renders the item's `Component` from the host `selectPluginSidebarTarget` picks,
 * inside the plugin's runtime and its own error boundary: a throwing item renders nothing. A legacy
 * `addSidebarItem` group renders the app's own row.
 */
export function PluginSidebarItem({ group, ...props }: PluginSidebarItemEntryProps) {
  if (group.kind === "legacy") {
    return (
      <LegacyPluginSidebarRow
        group={group}
        onBeforeNavigate={props.onBeforeNavigate}
        presentation={props.presentation}
      />
    );
  }
  return <ThemedPluginSidebarItem {...props} group={group} uniProps={pluginThemeMapping} />;
}

function PluginSidebarItemHost({
  group,
  section,
  fallbackAnchorRef,
  onBeforeNavigate,
  presentation = section === "footer" ? "inline" : "row",
  onNeedsRows,
  theme,
}: PluginSidebarItemHostProps & { theme: PluginTheme }) {
  const pathname = usePathname();
  const target =
    group.kind === "footer"
      ? group.target
      : selectPluginSidebarTarget(group, hostIdFromPathname(pathname));
  return (
    <PluginSidebarItemTargetHost
      key={`${target.plugin.serverId}:${target.item.id}`}
      target={target}
      section={section}
      fallbackAnchorRef={fallbackAnchorRef}
      onBeforeNavigate={onBeforeNavigate}
      presentation={presentation}
      onNeedsRows={onNeedsRows}
      theme={theme}
    />
  );
}

function PluginSidebarItemTargetHost({
  target,
  section,
  fallbackAnchorRef,
  onBeforeNavigate,
  presentation,
  onNeedsRows,
  theme,
}: {
  target: PluginSidebarTarget;
  section: PluginSidebarSection;
  fallbackAnchorRef: RefObject<View | null>;
  onBeforeNavigate?: () => void;
  presentation: SidebarItemPresentation;
  onNeedsRows?: () => void;
  theme: PluginTheme;
}) {
  const { plugin, item } = target;
  const pathname = usePathname();
  const routeParams = useGlobalSearchParams();
  const toast = useToast();
  // The content outlives `open` so the surface can play its exit and native sheet teardown.
  const [popover, setPopover] = useState<PopoverContent | null>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);
  // Read outside the popover root below: a row shown in a menu belongs to that menu.
  const enclosingMenu = useEnclosingMenu();
  const environment = useMemo<PluginEnvironment>(
    () => ({
      installation: plugin,
      toast,
      state: createPluginClientStateSource(plugin.serverId),
    }),
    [plugin, toast],
  );
  const showPopover = useCallback((content: PopoverContent | null) => {
    // A function passed to a state setter is an updater, so wrap the component.
    if (content) setPopover(() => content);
    setPopoverOpen(content !== null);
  }, []);
  const handleOpenChange = useCallback((open: boolean) => {
    if (!open) setPopoverOpen(false);
  }, []);
  return (
    <SurfaceErrorBoundary
      installation={plugin}
      Surface={item.Component}
      renderError={renderNothing}
    >
      <PluginEnvironmentProvider environment={environment}>
        <SidebarPopoverRoot open={popoverOpen} onOpenChange={handleOpenChange}>
          <SidebarItemContent
            plugin={plugin}
            item={item}
            section={section}
            presentation={presentation}
            enclosingMenu={presentation === "menu" ? enclosingMenu : null}
            theme={theme}
            currentScreen={currentPluginScreen(plugin, pathname, routeParams)}
            environment={environment}
            popover={popover}
            showPopover={showPopover}
            fallbackAnchorRef={fallbackAnchorRef}
            onBeforeNavigate={onBeforeNavigate}
            onNeedsRows={onNeedsRows}
          />
        </SidebarPopoverRoot>
      </PluginEnvironmentProvider>
    </SurfaceErrorBoundary>
  );
}

const ThemedPluginSidebarItem = withUnistyles(PluginSidebarItemHost);

function SidebarItemPopoverHost({
  plugin,
  item,
  section,
  frame,
  environment,
  occurrenceContext,
  Popover,
  hostProps,
  close,
  leave,
  openScreen,
}: {
  plugin: PluginSidebarTarget["plugin"];
  item: PluginSidebarTarget["item"];
  section: PluginSidebarSection;
  frame: SidebarItemFrame;
  environment: PluginEnvironment;
  occurrenceContext: { occurrenceKey: string; ephemeral?: boolean };
  Popover: PopoverContent;
  hostProps: PluginHostProps;
  close: () => void;
  /** Closes everything between the popover and the screen, the compact sidebar included. */
  leave: () => void;
  openScreen: (screen: PluginOpenScreenInput) => void;
}) {
  return (
    <SidebarPopoverSurface
      section={section}
      title={plugin.i18n.resolve(item.title, plugin.locale)}
      testID={`${frame.testID}-popover`}
    >
      <SurfaceErrorBoundary installation={plugin} Surface={Popover}>
        <PluginEnvironmentProvider environment={environment}>
          <MarkdownOccurrenceContext.Provider value={occurrenceContext}>
            <PluginPopoverContent leave={leave}>
              <Popover {...hostProps} close={close} openScreen={openScreen} />
            </PluginPopoverContent>
          </MarkdownOccurrenceContext.Provider>
        </PluginEnvironmentProvider>
      </SurfaceErrorBoundary>
    </SidebarPopoverSurface>
  );
}

function SidebarItemContent({
  plugin,
  item,
  section,
  presentation,
  enclosingMenu,
  theme,
  currentScreen,
  environment,
  popover,
  showPopover,
  fallbackAnchorRef,
  onBeforeNavigate,
  onNeedsRows,
}: {
  plugin: PluginSidebarTarget["plugin"];
  item: PluginSidebarTarget["item"];
  section: PluginSidebarSection;
  presentation: SidebarItemPresentation;
  enclosingMenu: MenuContextValue | null;
  theme: PluginTheme;
  currentScreen: PluginScreenLocation | null;
  environment: PluginEnvironment;
  popover: PopoverContent | null;
  showPopover: (content: PopoverContent | null) => void;
  fallbackAnchorRef: RefObject<View | null>;
  onBeforeNavigate?: () => void;
  onNeedsRows?: () => void;
}) {
  const { anchorTo, offerAnchor, releaseAnchor, anchorToFallback } =
    useSidebarPopoverAnchor("PluginSidebarItem");
  const hosts = useHosts();
  const compact = useIsCompactFormFactor();
  const hostLabel =
    hosts.find((host) => host.serverId === plugin.serverId)?.label ?? plugin.serverId;

  const hostProps = useMemo<PluginHostProps>(
    () => ({
      theme,
      host: { id: plugin.serverId, label: hostLabel },
      layout: { compact, platform: resolvePluginPlatform() },
    }),
    [compact, hostLabel, plugin.serverId, theme],
  );
  const navigate = usePluginNavigate();
  const openScreen = useCallback(
    (screen: PluginOpenScreenInput) => {
      openPluginScreen({
        plugin,
        screen,
        navigate,
        beforeNavigate() {
          showPopover(null);
          onBeforeNavigate?.();
        },
      });
    },
    [navigate, onBeforeNavigate, plugin, showPopover],
  );
  const openPopover = useCallback(
    (Content: PopoverContent) => {
      anchorToFallback(fallbackAnchorRef);
      showPopover(Content);
    },
    [anchorToFallback, fallbackAnchorRef, showPopover],
  );
  const close = useCallback(() => showPopover(null), [showPopover]);
  // A link that goes elsewhere closes the popover and the compact sidebar under it.
  const dismiss = useCallback(() => {
    close();
    onBeforeNavigate?.();
  }, [close, onBeforeNavigate]);
  const activeFooterIconIdRef = useRef<string | null>(null);
  const claimFooterIcon = useCallback((instanceId: string) => {
    if (activeFooterIconIdRef.current !== null && activeFooterIconIdRef.current !== instanceId) {
      throw new Error("addSidebarFooterIcon may render at most one SidebarFooterIcon");
    }
    activeFooterIconIdRef.current = instanceId;
    return () => {
      if (activeFooterIconIdRef.current === instanceId) {
        activeFooterIconIdRef.current = null;
      }
    };
  }, []);
  const railRowsRef = useRef(0);
  const claimRailRow = useCallback(
    (needsRow: boolean) => {
      railRowsRef.current += 1;
      if (needsRow || railRowsRef.current > 1) onNeedsRows?.();
      return () => {
        railRowsRef.current -= 1;
      };
    },
    [onNeedsRows],
  );
  const frame = useMemo<SidebarItemFrame>(
    () => ({
      section,
      kind: item.presentation === "icon" ? "icon" : "row",
      presentation,
      title: plugin.i18n.resolve(item.title, plugin.locale),
      testID:
        section === "header"
          ? `plugin-sidebar-${plugin.id}-${item.id}`
          : `plugin-sidebar-${section}-${plugin.id}-${item.id}`,
      claimFooterIcon,
      claimRailRow,
      anchorTo,
      offerAnchor,
      releaseAnchor,
    }),
    [
      anchorTo,
      claimFooterIcon,
      claimRailRow,
      item.id,
      item.presentation,
      item.title,
      offerAnchor,
      plugin,
      presentation,
      releaseAnchor,
      section,
    ],
  );
  const itemProps = useMemo<PluginSidebarItemProps>(
    () => ({ ...hostProps, currentScreen, openScreen, openPopover }),
    [currentScreen, hostProps, openPopover, openScreen],
  );
  const occurrenceContext = useMemo(
    () => ({
      occurrenceKey: `plugin-sidebar-item:${plugin.serverId}:${plugin.id}:${item.id}`,
      ephemeral: true,
    }),
    [item.id, plugin.id, plugin.serverId],
  );
  const Item = item.Component;
  const Popover = popover;
  return (
    <SidebarItemFrameContext.Provider value={frame}>
      <MarkdownOccurrenceContext.Provider value={occurrenceContext}>
        <PluginOverlayLeaveProvider value={dismiss}>
          {enclosingMenu ? (
            // The popover root around this item is closed, and a closed menu ignores presses.
            <MenuContextProvider value={enclosingMenu}>
              <Item {...itemProps} />
            </MenuContextProvider>
          ) : (
            <Item {...itemProps} />
          )}
        </PluginOverlayLeaveProvider>
        {Popover ? (
          <SidebarItemPopoverHost
            plugin={plugin}
            item={item}
            section={section}
            frame={frame}
            environment={environment}
            occurrenceContext={occurrenceContext}
            Popover={Popover}
            hostProps={hostProps}
            close={close}
            leave={dismiss}
            openScreen={openScreen}
          />
        ) : null}
      </MarkdownOccurrenceContext.Provider>
    </SidebarItemFrameContext.Provider>
  );
}
