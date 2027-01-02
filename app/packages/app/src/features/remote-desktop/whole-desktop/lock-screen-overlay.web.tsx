import type { ElevatedScreenPicture } from "@getpaseo/protocol/desktop-elevated-screen";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import React, { useCallback, useEffect, useMemo, useRef, type CSSProperties } from "react";

/**
 * The lock screen of a Windows computer. It covers the stream for as long as the
 * computer is locked, showing the pictures the elevated input service sends (or
 * black while there is none), with its own pointer and keyboard. Every event goes
 * to `send`, which seals it or drops it; nothing here reaches the ordinary input
 * path, because it may be part of a password. Nothing can be pasted: a password
 * on the clipboard would also travel by clipboard sync. Each event names the
 * picture it was made on. `onReturn` is offered once the computer is reported
 * unlocked but the service has not said so.
 */
export function LockScreenOverlay({
  picture,
  label,
  send,
  returnLabel,
  onReturn,
}: {
  picture: ElevatedScreenPicture | null;
  label: string;
  send(event: StreamInputEvent, madeOn: number | undefined): void;
  returnLabel: string;
  onReturn?: () => void;
}) {
  const madeOn = picture?.lock;
  const image = useRef<HTMLImageElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const url = useMemo(
    () =>
      picture
        ? URL.createObjectURL(new Blob([picture.jpeg.slice()], { type: "image/jpeg" }))
        : null,
    [picture],
  );
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  useEffect(() => surface.current?.focus(), []);

  /** Fractions (0..16384) of the picture, which is the whole screen; null outside it. */
  const point = useCallback(
    (event: { clientX: number; clientY: number }) => {
      const box = image.current?.getBoundingClientRect();
      if (!picture || !box || box.width <= 0 || box.height <= 0) return null;
      const scale = Math.min(box.width / picture.width, box.height / picture.height);
      const width = picture.width * scale;
      const height = picture.height * scale;
      const x = (event.clientX - box.left - (box.width - width) / 2) / width;
      const y = (event.clientY - box.top - (box.height - height) / 2) / height;
      if (x < 0 || x > 1 || y < 0 || y > 1) return null;
      return { x: Math.round(x * 16384), y: Math.round(y * 16384) };
    },
    [picture],
  );

  const button = useCallback(
    (event: React.PointerEvent, down: boolean) => {
      event.preventDefault();
      event.stopPropagation();
      surface.current?.focus();
      const at = point(event);
      if (!at) return;
      const names = ["left", "middle", "right"] as const;
      send(
        {
          kind: "pointer",
          ...at,
          down,
          button: names[event.button] ?? "left",
          space: "normalized",
        },
        madeOn,
      );
    },
    [point, send, madeOn],
  );
  const onPointerDown = useCallback((event: React.PointerEvent) => button(event, true), [button]);
  const onPointerUp = useCallback((event: React.PointerEvent) => button(event, false), [button]);

  const onKey = useCallback(
    (event: React.KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const down = event.type === "keydown";
      // A typed character goes as text, so the viewer's keyboard layout decides it.
      const typed =
        event.key.length === 1 &&
        !event.metaKey &&
        (event.getModifierState("AltGraph") || (!event.ctrlKey && !event.altKey));
      if (typed) {
        if (down) send({ kind: "text", text: event.key }, madeOn);
        return;
      }
      send({ kind: "key", key: event.key, code: event.code, down }, madeOn);
    },
    [send, madeOn],
  );
  const onWheel = useCallback(
    (event: React.WheelEvent) => {
      event.stopPropagation();
      const notches = (delta: number) => (delta === 0 ? 0 : Math.sign(delta));
      send({ kind: "scroll", dx: notches(event.deltaX), dy: -notches(event.deltaY) }, madeOn);
    },
    [send, madeOn],
  );
  const swallow = useCallback((event: React.SyntheticEvent) => event.preventDefault(), []);
  const keepFromSurface = useCallback((event: React.SyntheticEvent) => event.stopPropagation(), []);

  return (
    <div
      ref={surface}
      role="application"
      aria-label={label}
      data-testid="desktop-lock-screen"
      tabIndex={0}
      style={SURFACE}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onContextMenu={swallow}
      onKeyDown={onKey}
      onKeyUp={onKey}
      onPaste={swallow}
      onWheel={onWheel}
    >
      {url ? <img ref={image} src={url} alt={label} draggable={false} style={IMAGE} /> : null}
      {onReturn ? (
        <button
          type="button"
          style={RETURN}
          onClick={onReturn}
          onPointerDown={keepFromSurface}
          onPointerUp={keepFromSurface}
          onKeyDown={keepFromSurface}
          onKeyUp={keepFromSurface}
        >
          {returnLabel}
        </button>
      ) : null}
    </div>
  );
}

const SURFACE: CSSProperties = {
  position: "absolute",
  inset: 0,
  background: "#000",
  outline: "none",
  touchAction: "none",
  zIndex: 2,
};
const RETURN: CSSProperties = {
  position: "absolute",
  bottom: 16,
  left: "50%",
  transform: "translateX(-50%)",
  padding: "8px 16px",
  cursor: "pointer",
};
const IMAGE: CSSProperties = {
  width: "100%",
  height: "100%",
  objectFit: "contain",
  userSelect: "none",
};
