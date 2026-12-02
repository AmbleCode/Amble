import { createElement, type CSSProperties, type ReactNode } from "react";
import type { FoldLayout } from "@/features/app-development/app-preview";

function hingeGradient(orientation: FoldLayout["orientation"]): string {
  const direction = orientation === "vertical" ? "90deg" : "180deg";
  return `linear-gradient(${direction}, #050505, #1c1c1e 50%, #050505)`;
}

/**
 * Paints the part of the fold no screen shows. It never takes pointer input, so the page under
 * test keeps working; a continuous display gets a hairline crease instead of a band.
 */
export function renderFoldOverlay(layout: FoldLayout): ReactNode {
  const { hinge, orientation } = layout;
  const crease = hinge.width === 0 || hinge.height === 0;
  const style: CSSProperties = {
    position: "absolute",
    left: hinge.x,
    top: hinge.y,
    width: crease && orientation === "vertical" ? 1 : hinge.width,
    height: crease && orientation === "horizontal" ? 1 : hinge.height,
    pointerEvents: "none",
    background: crease ? "rgba(128,128,128,0.6)" : hingeGradient(orientation),
  };
  return createElement("div", {
    style,
    "aria-label": crease ? "Display fold" : "Device hinge",
    "data-testid": "split-display-fold",
  });
}

/** The device-sized frame around the webview host, with the fold drawn over it. */
export function renderSplitDisplayFrame(
  layout: FoldLayout,
  hostStyle: CSSProperties,
  setHostNode: (node: HTMLDivElement | null) => void,
): ReactNode {
  return createElement(
    "div",
    {
      style: {
        position: "relative",
        width: hostStyle.width,
        height: hostStyle.height,
        boxShadow: hostStyle.boxShadow,
        flexShrink: 0,
      },
      "data-testid": "split-display-frame",
    },
    createElement("div", {
      ref: setHostNode,
      "data-testid": "split-display-host",
      style: { ...hostStyle, width: "100%", height: "100%", boxShadow: "none" },
    }),
    renderFoldOverlay(layout),
  );
}
