import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { orbUniformColors } from "./orb-colors";
import { ORB_FRAGMENT_SOURCE, ORB_VERTEX_SOURCE } from "./orb-shader";
import { ORB_STILL_TIME, type OrbRendererProps } from "./orb-renderer-props";

// The web and desktop orb draws react-native-magic-orb's shader (see orb-shader.ts) with WebGL. One
// shared off-screen context draws every frame and each orb copies it into its own 2D canvas, so a
// roster of orbs never runs out of WebGL contexts and nothing downloads CanvasKit.

const MAX_PIXEL_RATIO = 2;
const MAX_STEP_SECONDS = 0.1;

interface Painter {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  uniforms: Record<string, WebGLUniformLocation | null>;
}

let painter: Painter | null | undefined;

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

function createPainter(): Painter | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true });
  if (!gl) return null;
  const vertex = compile(gl, gl.VERTEX_SHADER, ORB_VERTEX_SOURCE);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, ORB_FRAGMENT_SOURCE);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const names = [
    "iTime",
    "iResolution",
    "color1",
    "color2",
    "color3",
    "color4",
    "color5",
    "colorCount",
    "noiseScale",
    "innerRadius",
    "intensity",
    "noiseSpeed",
    "glowIntensity",
  ];
  const uniforms: Painter["uniforms"] = {};
  for (const name of names) uniforms[name] = gl.getUniformLocation(program, name);
  return { canvas, gl, uniforms };
}

function getPainter(): Painter | null {
  if (painter === undefined) painter = createPainter();
  return painter;
}

/** Draws one frame on the shared context. Returns it for copying, or null when WebGL is missing. */
function paintFrame(
  colors: readonly string[],
  pixels: number,
  seconds: number,
): CanvasImageSource | null {
  const shared = getPainter();
  if (!shared) return null;
  const { canvas, gl, uniforms } = shared;
  if (canvas.width !== pixels || canvas.height !== pixels) {
    canvas.width = pixels;
    canvas.height = pixels;
  }
  gl.viewport(0, 0, pixels, pixels);
  const palette = orbUniformColors(colors);
  gl.uniform1f(uniforms.iTime!, seconds);
  gl.uniform2f(uniforms.iResolution!, pixels, pixels);
  palette.slots.forEach((slot, index) => {
    gl.uniform3f(uniforms[`color${index + 1}`]!, slot[0], slot[1], slot[2]);
  });
  gl.uniform1f(uniforms.colorCount!, palette.count);
  gl.uniform1f(uniforms.noiseScale!, 0.85);
  gl.uniform1f(uniforms.innerRadius!, 0.6);
  gl.uniform1f(uniforms.intensity!, 0.4);
  gl.uniform1f(uniforms.noiseSpeed!, 0.5);
  gl.uniform1f(uniforms.glowIntensity!, 0.7);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return canvas;
}

function pixelRatio(): number {
  return Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
}

/** What shows when the browser has no WebGL: the same colours as a soft ring. */
function fallbackStyle(colors: readonly string[], size: number): CSSProperties {
  const stops = colors.join(", ");
  return {
    width: size * 0.7,
    height: size * 0.7,
    borderRadius: "50%",
    background: `conic-gradient(${stops}, ${colors[0] ?? "transparent"})`,
    boxShadow: `0 0 ${size * 0.18}px ${colors[0] ?? "transparent"}`,
  };
}

export function OrbRenderer({
  colors,
  size,
  animated,
  stillTime = ORB_STILL_TIME,
  speed = 1,
}: OrbRendererProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const seconds = useRef(stillTime);
  const [unsupported, setUnsupported] = useState(false);
  const colorKey = colors.join(",");

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pixels = Math.max(1, Math.round(size * pixelRatio()));
    canvas.width = pixels;
    canvas.height = pixels;
    const context = canvas.getContext("2d");
    const list = colorKey.split(",");
    if (!animated) seconds.current = stillTime;
    const draw = () => {
      const frame = paintFrame(list, pixels, seconds.current);
      if (!frame || !context) {
        setUnsupported(true);
        return false;
      }
      context.clearRect(0, 0, pixels, pixels);
      context.drawImage(frame, 0, 0);
      return true;
    };
    if (!draw() || !animated) return;
    let handle = 0;
    let previous: number | null = null;
    const tick = (now: number) => {
      const step = previous === null ? 0 : Math.min((now - previous) / 1000, MAX_STEP_SECONDS);
      previous = now;
      seconds.current += step * speed;
      draw();
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [colorKey, size, animated, speed, stillTime]);

  if (unsupported)
    return <div data-testid="bot-orb-fallback" style={fallbackStyle(colors, size)} />;
  return (
    <canvas
      ref={canvasRef}
      data-testid="bot-orb-canvas"
      aria-hidden
      style={{ width: size, height: size, display: "block" }}
    />
  );
}
