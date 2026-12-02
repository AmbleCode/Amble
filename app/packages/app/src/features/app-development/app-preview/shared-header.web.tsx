import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Ref } from "react";
import { ScrollView, View } from "react-native";
import type { PreviewHeaderProps } from "./shared-header";
import { PreviewHeaderContext } from "./shared-header-context";
import { PreviewToolbarRow } from "./toolbar-layout";

const frameStyle: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  flex: 1,
  minHeight: 0,
  minWidth: 0,
  position: "relative",
};
const navigationScrollStyle = { flex: 1, minWidth: 0 };
const centeredNavigationStyle = { flexGrow: 1, justifyContent: "center" as const };
const optionsStyle: CSSProperties = { display: "flex", width: "max-content" };

const statusLayoutProperties = [
  "display",
  "width",
  "box-sizing",
  "padding-inline-start",
  "min-height",
  "align-content",
  "overflow-wrap",
] as const;

/** Reserve the choices' space without moving or remounting the live status. */
function inlineStatus(node: HTMLElement, observer: ResizeObserver) {
  observer.observe(node);
  const original = statusLayoutProperties.map((property) => [
    property,
    node.style.getPropertyValue(property),
  ]);
  const applied = new Map<string, string>();
  return {
    update(inset: number, height: number) {
      const values = [
        "block",
        "100%",
        "border-box",
        `${inset}px`,
        `${height}px`,
        "center",
        "anywhere",
      ];
      statusLayoutProperties.forEach((property, index) => {
        node.style.setProperty(property, values[index]);
        applied.set(property, node.style.getPropertyValue(property));
      });
    },
    restore() {
      observer.unobserve(node);
      for (const [property, value] of original) {
        if (node.style.getPropertyValue(property) === applied.get(property))
          node.style.setProperty(property, value);
      }
    },
  };
}

/** Keep the owners mounted; only the header's geometry changes when both groups fit. */
export function PreviewHeader({
  navigation,
  navigationStyle,
  children,
  enabled,
}: PreviewHeaderProps) {
  const frame = useRef<HTMLDivElement>(null);
  const options = useRef<HTMLDivElement>(null);
  const navigationRow = useRef<HTMLDivElement>(null);
  const [toolbar, setToolbar] = useState<HTMLElement | null>(null);
  const [shared, setShared] = useState({ inset: 0, height: 0, status: false });
  useLayoutEffect(() => {
    if (!frame.current || !options.current || !navigationRow.current) return;
    const root = frame.current;
    const choices = options.current;
    const nav = navigationRow.current;
    const minimumHeight = toolbar ? Number.parseFloat(getComputedStyle(toolbar).minHeight) || 0 : 0;
    let statusNode: HTMLElement | undefined;
    let statusLayout: ReturnType<typeof inlineStatus> | undefined;
    const measure = () => {
      // DOM rects include CSS zoom; padding and scrollWidth use layout pixels.
      const width = root.clientWidth;
      const scale = root.getBoundingClientRect().width / width || 1;
      const navRow = nav.firstElementChild as HTMLElement;
      const navStyle = getComputedStyle(navRow);
      const padding = Number.parseFloat(navStyle.paddingLeft) || 0;
      // Reserve equal space on each side so controls center on the whole pane.
      const inset = choices.getBoundingClientRect().width / scale + padding * 2;
      const navigationHeight =
        choices.getBoundingClientRect().height / scale +
        (Number.parseFloat(navStyle.paddingTop) || 0) +
        (Number.parseFloat(navStyle.paddingBottom) || 0) +
        (Number.parseFloat(navStyle.borderBottomWidth) || 0);
      const navigationHeightInFlow =
        getComputedStyle(nav).position === "absolute"
          ? 0
          : nav.getBoundingClientRect().height / scale;
      const contentTop = root.getBoundingClientRect().top + navigationHeightInFlow * scale;
      const leadingStatus = Array.from(
        root.querySelectorAll<HTMLElement>(
          '[role="status"], [role="alert"], [aria-live="polite"], [aria-live="assertive"]',
        ),
      ).find((node) => {
        if (nav.contains(node) || toolbar?.contains(node)) return false;
        const bounds = node.getBoundingClientRect();
        return bounds.width > 0 && Math.abs(bounds.top - contentTop) <= scale;
      });
      if (leadingStatus !== statusNode) {
        statusLayout?.restore();
        statusNode = leadingStatus;
        statusLayout = leadingStatus ? inlineStatus(leadingStatus, observer) : undefined;
      }
      if (statusNode && statusLayout) {
        statusLayout.update(inset, navigationHeight);
        const height = Math.max(
          navigationHeight,
          statusNode.getBoundingClientRect().height / scale,
        );
        setShared((old) =>
          old.inset === inset && old.height === height && old.status
            ? old
            : { inset, height, status: true },
        );
        return;
      }
      if (!enabled || !toolbar) {
        setShared((old) => (old.inset ? { inset: 0, height: 0, status: false } : old));
        return;
      }
      const rowStyle = getComputedStyle(toolbar);
      const controls = Array.from(toolbar.children).filter(
        (child): child is HTMLElement =>
          child instanceof HTMLElement && getComputedStyle(child).display !== "none",
      );
      const controlWidth = controls.reduce(
        (total, child) =>
          total + Math.max(child.getBoundingClientRect().width / scale, child.scrollWidth),
        0,
      );
      const height = Math.max(
        minimumHeight,
        navigationHeight,
        ...controls.map(
          (child) =>
            child.getBoundingClientRect().height / scale +
            (Number.parseFloat(rowStyle.paddingTop) || 0) +
            (Number.parseFloat(rowStyle.paddingBottom) || 0) +
            (Number.parseFloat(rowStyle.borderBottomWidth) || 0),
        ),
      );
      const gap = Number.parseFloat(rowStyle.columnGap) || 0;
      // Other content preceding the controls retains its own layout.
      const contentBeforeToolbar =
        (toolbar.getBoundingClientRect().top - root.getBoundingClientRect().top) / scale -
        navigationHeightInFlow;
      const fits =
        contentBeforeToolbar <= 1 &&
        inset > 0 &&
        controlWidth > 0 &&
        controlWidth + gap * Math.max(0, controls.length - 1) + inset * 2 <= width;
      const next = fits ? { inset, height, status: false } : { inset: 0, height: 0, status: false };
      setShared((old) =>
        old.inset === next.inset && old.height === next.height && old.status === next.status
          ? old
          : next,
      );
    };
    const observer = new ResizeObserver(measure);
    for (const node of [root, choices, ...(toolbar ? [toolbar, ...toolbar.children] : [])])
      observer.observe(node);
    measure();
    // Custom dimensions and conditional actions can change the available controls.
    const mutations = new MutationObserver(() => {
      for (const child of toolbar?.children ?? []) observer.observe(child);
      measure();
    });
    mutations.observe(root, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      mutations.disconnect();
      statusLayout?.restore();
    };
  }, [enabled, toolbar]);
  const header = useMemo(
    () => ({
      toolbarRef: setToolbar as unknown as Ref<View>,
      toolbarStyle:
        shared.inset && !shared.status
          ? { paddingHorizontal: shared.inset, minHeight: shared.height }
          : undefined,
    }),
    [shared],
  );
  const navigationRowStyle = useMemo<CSSProperties | undefined>(
    () =>
      shared.inset
        ? { position: "absolute", top: 0, left: 0, width: shared.inset, zIndex: 1 }
        : undefined,
    [shared.inset],
  );
  return (
    <div ref={frame} style={frameStyle}>
      <div ref={navigationRow} style={navigationRowStyle}>
        <PreviewToolbarRow
          style={[navigationStyle, shared.inset ? { minHeight: shared.height } : undefined]}
          testID="unified-preview-nav"
        >
          <ScrollView
            horizontal
            contentContainerStyle={shared.inset ? undefined : centeredNavigationStyle}
            showsHorizontalScrollIndicator={false}
            style={navigationScrollStyle}
          >
            <div ref={options} style={optionsStyle}>
              {navigation}
            </div>
          </ScrollView>
        </PreviewToolbarRow>
      </div>
      <PreviewHeaderContext value={header}>{children}</PreviewHeaderContext>
    </div>
  );
}
