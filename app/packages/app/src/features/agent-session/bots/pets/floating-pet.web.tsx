// The floating pet. Portions Copyright (c) 2025 Nous Research. MIT License; see
// legal/third-party-notices.txt. It draws inside the window only.
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { AnimatedPet } from "./animated-pet.web";
import type { PetEntry } from "./petdex";
import {
  buildLedges,
  fallStep,
  GROUND_EPS,
  groundTop,
  HOP_MS,
  hopPosition,
  nextWanderPlan,
  PERCH_SELECTOR,
  resolveLedge,
} from "./pet-ledges";
import { pickPauseMs, stepRoam } from "./pet-roam";
import type { PetState } from "./pet-sheet";
import { usePetBeats } from "./pet-beats";
import { nextScaleFromWheel, PET_BASE_SIZE } from "./pet-state";
import { usePetPrefsStore } from "./pet-prefs-store";
import { PetStarBurst } from "./pet-star-burst.web";

const MARGIN = 16;
const AT_REST = { direction: 0, jumping: false } as const;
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
  whiteSpace: "nowrap" as const,
  pointerEvents: "none" as const,
  background: "rgba(30,30,34,0.92)",
  color: "#f2f2f4",
  border: "1px solid rgba(255,255,255,0.14)",
};

function shownState(
  state: PetState,
  motion: { direction: -1 | 0 | 1; jumping: boolean },
): PetState {
  if (motion.jumping) return "jump";
  if (motion.direction !== 0) return "run";
  return state;
}

function viewport() {
  return { width: window.innerWidth || 800, height: window.innerHeight || 600 };
}
function clamp(value: number, max: number) {
  return Math.max(0, Math.min(value, Math.max(0, max)));
}

export function FloatingBotPet({ pet, state }: { pet: PetEntry; state: PetState }) {
  const scale = usePetPrefsStore((s) => s.scale);
  const roam = usePetPrefsStore((s) => s.roam);
  const saved = usePetPrefsStore((s) => s.position);
  const setScale = usePetPrefsStore((s) => s.setScale);
  const setPosition = usePetPrefsStore((s) => s.setPosition);
  const size = Math.round(PET_BASE_SIZE * scale);
  const width = Math.round(size * (192 / 208));
  const [point, setPoint] = useState<{ x: number; y: number }>(() => {
    const { width: vw, height: vh } = viewport();
    return saved
      ? { x: clamp(saved.x * vw, vw - width), y: clamp(saved.y * vh, vh - size) }
      : { x: vw - width - MARGIN, y: vh - size - MARGIN };
  });
  const [motion, setMotion] = useState<{ direction: -1 | 0 | 1; jumping: boolean }>(AT_REST);
  const { direction } = motion;
  const [dragging, setDragging] = useState(false);
  const elementRef = useRef<HTMLDivElement | null>(null);
  const dragOffset = useRef({ x: 0, y: 0 });

  // Keep the pet on screen when the window shrinks or the person resizes the pet.
  useEffect(() => {
    const fit = () => {
      const { width: vw, height: vh } = viewport();
      setPoint((current) => ({ x: clamp(current.x, vw - width), y: clamp(current.y, vh - size) }));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [size, width]);

  // Alt + wheel resizes it; a plain scroll still scrolls the page beneath.
  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.altKey) return;
      event.preventDefault();
      setScale(nextScaleFromWheel(usePetPrefsStore.getState().scale, event.deltaY));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [setScale]);

  // Wander over the page's surfaces while its bot is at rest and nobody is dragging it: drop onto
  // whatever is below, walk along it, pause, and sometimes hop to a neighbouring surface.
  const wandering = roam && state === "idle" && !dragging;
  const pointRef = useRef(point);
  useEffect(() => {
    pointRef.current = point;
  }, [point]);
  useEffect(() => {
    if (!wandering) {
      setMotion(AT_REST);
      return;
    }
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let pos = { ...pointRef.current };
    let phase: "pause" | "walk" | "hop" = "pause";
    let pauseUntil = performance.now();
    let target = pos.x;
    let hop: {
      from: { x: number; y: number };
      to: { x: number; y: number };
      progress: number;
    } | null = null;
    let velocity = 0;
    let last = performance.now();
    let raf = 0;
    const measure = () =>
      buildLedges(
        width,
        size,
        viewport(),
        Array.from(document.querySelectorAll(PERCH_SELECTOR), (el) => el.getBoundingClientRect()),
      );
    const loop = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      const ledges = measure();
      let heading: -1 | 0 | 1 = 0;
      let jumping = false;
      if (phase === "hop" && hop) {
        hop.progress += dt / HOP_MS;
        pos = hopPosition(hop.from, hop.to, hop.progress);
        jumping = true;
        if (hop.progress >= 1) {
          pos = { ...hop.to };
          hop = null;
          phase = "pause";
          pauseUntil = now + pickPauseMs();
        }
      } else {
        const ledge = resolveLedge(ledges, pos.x, pos.y, size);
        const ground = groundTop(ledge, size);
        if (pos.y < ground - GROUND_EPS) {
          const fall = fallStep(pos.y, velocity, ground, dt);
          pos = { x: pos.x, y: fall.y };
          velocity = fall.velocity;
          jumping = true;
        } else {
          velocity = 0;
          pos = { x: Math.max(ledge.left, Math.min(ledge.right, pos.x)), y: ground };
          if (phase === "pause" && now >= pauseUntil) {
            const plan = nextWanderPlan(ledges, ledge, pos.x);
            if (plan.kind === "hop") {
              hop = {
                from: pos,
                to: { x: plan.landingX, y: groundTop(plan.to, size) },
                progress: 0,
              };
              phase = "hop";
            } else {
              target = plan.target;
              phase = "walk";
            }
          } else if (phase === "walk") {
            const step = stepRoam(pos.x, target, dt);
            pos = { x: Math.max(ledge.left, Math.min(ledge.right, step.x)), y: pos.y };
            heading = step.direction;
            if (step.arrived) {
              phase = "pause";
              pauseUntil = now + pickPauseMs();
            }
          }
        }
      }
      setPoint((current) => (current.x === pos.x && current.y === pos.y ? current : { ...pos }));
      setMotion((current) =>
        current.direction === heading && current.jumping === jumping
          ? current
          : { direction: heading, jumping },
      );
      raf = requestAnimationFrame(loop);
    };
    pauseUntil = performance.now() + pickPauseMs();
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      setMotion(AT_REST);
    };
  }, [wandering, width, size]);

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      dragOffset.current = { x: event.clientX - point.x, y: event.clientY - point.y };
      setDragging(true);
    },
    [point.x, point.y],
  );
  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (!dragging) return;
      const { width: vw, height: vh } = viewport();
      setPoint({
        x: clamp(event.clientX - dragOffset.current.x, vw - width),
        y: clamp(event.clientY - dragOffset.current.y, vh - size),
      });
    },
    [dragging, size, width],
  );
  const onPointerUp = useCallback(() => {
    if (!dragging) return;
    setDragging(false);
    const { width: vw, height: vh } = viewport();
    setPosition({ x: point.x / vw, y: point.y / vh });
  }, [dragging, point.x, point.y, setPosition]);

  // A finished turn throws a burst of stars; the bubble follows the animation it accompanies.
  const { line, burst } = usePetBeats(state);

  const frame = useMemo(
    () => ({
      position: "fixed" as const,
      left: point.x,
      top: point.y,
      width,
      height: size,
      zIndex: 40,
      cursor: dragging ? "grabbing" : "grab",
      touchAction: "none" as const,
      userSelect: "none" as const,
    }),
    [dragging, point.x, point.y, size, width],
  );
  const shown = shownState(state, motion);
  return (
    <div
      ref={elementRef}
      style={frame}
      data-testid="floating-bot-pet"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {line ? (
        <div role="status" data-testid="floating-bot-pet-bubble" style={BUBBLE_STYLE}>
          {line}
        </div>
      ) : null}
      <AnimatedPet
        spritesheetUrl={pet.spritesheetUrl}
        state={shown}
        direction={direction}
        size={size}
      />
      {burst > 0 ? <PetStarBurst key={burst} size={size} /> : null}
    </div>
  );
}
