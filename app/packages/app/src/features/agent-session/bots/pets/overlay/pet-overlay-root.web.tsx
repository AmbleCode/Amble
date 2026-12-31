// The pop-out pet window's whole renderer. Portions Copyright (c) 2025 Nous Research. MIT
// License; see legal/third-party-notices.txt. It holds no
// state of its own: the app window sends what to draw, and this window reports drags, resizes
// and double-clicks back. It never connects to a host.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactElement,
} from "react";
import { getDesktopHost } from "@/desktop/host";
import { AnimatedPet } from "../animated-pet.web";
import { PetStarBurst } from "../pet-star-burst.web";
import {
  isOpaqueAt,
  OVERLAY_PAD,
  overlayWindowSize,
  zoomedRoom,
  readOverlayState,
  resizeAnchoredAtFeet,
  type OverlayState,
  type ScreenBounds,
} from "./overlay-protocol";

const DRAG_THRESHOLD_PX = 4;
const BUBBLE_STYLE = {
  position: "absolute" as const,
  bottom: "100%",
  left: "50%",
  transform: "translateX(-50%)",
  marginBottom: 4,
  padding: "3px 8px",
  borderRadius: 10,
  fontSize: 11,
  fontWeight: 500,
  lineHeight: "14px",
  maxWidth: 200,
  whiteSpace: "normal" as const,
  wordBreak: "break-word" as const,
  textAlign: "center" as const,
  pointerEvents: "none" as const,
  background: "rgba(30,30,34,0.92)",
  color: "#f2f2f4",
  border: "1px solid rgba(255,255,255,0.14)",
};

/** A click waits this long to see whether it is the first of a double click. */
const DOUBLE_CLICK_MS = 260;

function currentBounds(): ScreenBounds {
  return {
    x: window.screenX,
    y: window.screenY,
    width: window.outerWidth,
    height: window.outerHeight,
  };
}

export function PetOverlayRoot(): ReactElement | null {
  const bridge = getDesktopHost()?.petOverlay;
  const [state, setState] = useState<OverlayState | null>(null);
  const holder = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{
    pointerX: number;
    pointerY: number;
    start: ScreenBounds;
    moved: boolean;
  } | null>(null);
  const ignoring = useRef(false);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(clickTimer.current), []);

  // The window is transparent: nothing of the page may paint behind the pet.
  // The page paints an opaque themed background (public/index.html's dark-mode rule, the root
  // element, and the app's own theme) so normal windows never flash white. In the
  // pet window, a late `!important` rule forces every host layer see-through; inline styles on html and
  // body alone leave #root and its children painting a black box.
  useEffect(() => {
    const style = document.createElement("style");
    style.setAttribute("data-amble-pet-overlay", "");
    style.textContent =
      "html,body,#root{background:transparent !important;background-color:transparent !important;overflow:hidden !important;}";
    document.head.appendChild(style);
    return () => style.remove();
  }, []);

  // Receive what to draw, and ask for it as soon as this window can listen.
  useEffect(() => {
    if (!bridge) return;
    const stop = bridge.onState((payload) => {
      const next = readOverlayState(payload);
      if (next) setState(next);
    });
    bridge.sendControl({ type: "ready" });
    return stop;
  }, [bridge]);

  // When the pet changes size the window follows, keeping its feet where they were.
  const size = state?.size ?? null;
  useEffect(() => {
    if (!bridge || size === null) return;
    const fit = () => {
      const wanted = zoomedRoom(overlayWindowSize(size), window.outerWidth, window.innerWidth);
      const current = currentBounds();
      // Above 100% display scaling the size read back can be a pixel or two off.
      if (
        Math.abs(current.width - wanted.width) <= 2 &&
        Math.abs(current.height - wanted.height) <= 2
      )
        return;
      bridge.setBounds(resizeAnchoredAtFeet(current, wanted));
    };
    fit();
    // The interface size is applied after the page loads, which shows as a resize.
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [bridge, size]);

  // Alt + wheel resizes it, as in the app window.
  const ready = state !== null;
  useEffect(() => {
    const element = holder.current;
    if (!element || !bridge) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.altKey || event.deltaY === 0) return;
      event.preventDefault();
      bridge.sendControl({ type: "scale", direction: event.deltaY < 0 ? 1 : -1 });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [bridge, ready]);

  const setIgnore = useCallback(
    (value: boolean) => {
      if (ignoring.current === value) return;
      ignoring.current = value;
      bridge?.setIgnoreMouse(value);
    },
    [bridge],
  );

  // Only the pet's own pixels catch the pointer; the transparent margins pass clicks through.
  const hitTest = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (drag.current) return;
      const canvas = holder.current?.querySelector("canvas");
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const inside =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      if (!inside) return setIgnore(true);
      const context = canvas.getContext("2d");
      if (!context) return setIgnore(false);
      const x = Math.floor(((event.clientX - rect.left) / rect.width) * canvas.width);
      const y = Math.floor(((event.clientY - rect.top) / rect.height) * canvas.height);
      const opaque = isOpaqueAt((px, py) => context.getImageData(px, py, 1, 1).data, x, y);
      setIgnore(!opaque);
    },
    [setIgnore],
  );

  const onPointerDown = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerX: event.screenX,
      pointerY: event.screenY,
      start: currentBounds(),
      moved: false,
    };
  }, []);
  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const active = drag.current;
      if (!active) return hitTest(event);
      const dx = event.screenX - active.pointerX;
      const dy = event.screenY - active.pointerY;
      if (!active.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      active.moved = true;
      // Ask for the pet's own size: above 100% display scaling Windows rounds the size read back
      // from the window up, and echoing that grows the window on every drag.
      const room =
        size === null
          ? active.start
          : zoomedRoom(overlayWindowSize(size), window.outerWidth, window.innerWidth);
      bridge?.setBounds({
        x: active.start.x + dx,
        y: active.start.y + dy,
        width: room.width,
        height: room.height,
      });
    },
    [bridge, hitTest, size],
  );
  const onPointerUp = useCallback(() => {
    const active = drag.current;
    drag.current = null;
    if (!active || !bridge) return;
    if (active.moved) {
      bridge.sendControl({ type: "bounds", bounds: currentBounds() });
      return;
    }
    clearTimeout(clickTimer.current);
    clickTimer.current = setTimeout(() => {
      clickTimer.current = undefined;
      bridge.sendControl({ type: "ask" });
    }, DOUBLE_CLICK_MS);
  }, [bridge]);
  const onDoubleClick = useCallback(() => {
    clearTimeout(clickTimer.current);
    clickTimer.current = undefined;
    bridge?.sendControl({ type: "toggle-app" });
  }, [bridge]);

  const petBox = useMemo(() => ({ position: "relative" as const, height: size ?? 0 }), [size]);
  const frame = useMemo(
    () => ({
      position: "fixed" as const,
      inset: 0,
      display: "flex",
      alignItems: "flex-end",
      justifyContent: "center",
      paddingBottom: OVERLAY_PAD / 2,
      touchAction: "none" as const,
      userSelect: "none" as const,
    }),
    [],
  );
  if (!bridge || !state) return null;
  return (
    <div
      ref={holder}
      style={frame}
      data-testid="pet-overlay-root"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
    >
      <div style={petBox}>
        {state.line ? (
          <div role="status" data-testid="pet-overlay-bubble" style={BUBBLE_STYLE}>
            {state.line}
          </div>
        ) : null}
        <AnimatedPet
          spritesheetUrl={state.spritesheetUrl}
          state={state.state}
          size={state.size}
          readable
        />
        {state.burst > 0 ? <PetStarBurst key={state.burst} size={state.size} /> : null}
      </div>
    </div>
  );
}
