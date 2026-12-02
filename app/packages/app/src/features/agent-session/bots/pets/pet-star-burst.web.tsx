// A one-shot radial star burst when a bot finishes. Portions Copyright (c) 2025 Nous Research.
// MIT License; see legal/third-party-notices.txt.
import { useEffect, useMemo, useRef } from "react";

const GOLD = "#ffd76a";
const COUNT = 14;
const VELOCITY = 320;
const DECAY = 0.9;
const GRAVITY = 90;

interface Star {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  ttl: number;
  color: string;
}

function sparkle(ctx: CanvasRenderingContext2D, size: number, color: string) {
  ctx.fillStyle = color;
  for (const [rx, ry] of [
    [size, size * 0.26],
    [size * 0.26, size],
  ]) {
    ctx.beginPath();
    ctx.moveTo(0, -ry);
    ctx.lineTo(rx, 0);
    ctx.lineTo(0, ry);
    ctx.lineTo(-rx, 0);
    ctx.closePath();
    ctx.fill();
  }
}

export function PetStarBurst({ size }: { size: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const extent = Math.round(size * 1.6);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(extent * ratio);
    canvas.height = Math.round(extent * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const stars: Star[] = Array.from({ length: COUNT }, () => {
      const angle = Math.random() * Math.PI * 2;
      const speed = VELOCITY * (0.4 + Math.random() * 0.7);
      return {
        x: extent / 2,
        y: extent / 2,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 3 + Math.random() * 4.5,
        life: 0,
        ttl: 0.7 + Math.random() * 0.6,
        color: Math.random() < 0.65 ? GOLD : "#ffffff",
      };
    });
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const decay = Math.pow(DECAY, dt * 60);
      ctx.clearRect(0, 0, extent, extent);
      ctx.globalCompositeOperation = "lighter";
      let alive = false;
      for (const star of stars) {
        star.life += dt;
        if (star.life >= star.ttl) continue;
        alive = true;
        star.vx *= decay;
        star.vy = star.vy * decay + GRAVITY * dt;
        star.x += star.vx * dt;
        star.y += star.vy * dt;
        ctx.save();
        ctx.translate(star.x, star.y);
        ctx.globalAlpha = 1 - star.life / star.ttl;
        sparkle(ctx, star.size, star.color);
        ctx.restore();
      }
      if (alive) raf = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, extent, extent);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [extent]);
  const style = useMemo(
    () => ({
      position: "absolute" as const,
      left: "50%",
      top: "50%",
      width: extent,
      height: extent,
      transform: "translate(-50%, -50%)",
      pointerEvents: "none" as const,
    }),
    [extent],
  );
  return <canvas ref={canvasRef} aria-hidden="true" style={style} />;
}
