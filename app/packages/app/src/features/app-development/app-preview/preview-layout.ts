import type { PreviewLayout } from "./unified-preview-state";

/**
 * What the workspace declares that Amble can actually launch. A script is the
 * browser app; a native project is the Expo or React Native app the simulator
 * preview builds.
 */
export interface PreviewProjectShape {
  hasScript: boolean;
  hasNative: boolean;
}

/**
 * The arrangement for a project that has not been chosen yet. A project that
 * offers both ways shows both on a wide pane, so neither app is hidden. While the
 * manifest is still being read the caller reveals Script rather than flashing a
 * native layout that may not exist.
 */
export function detectPreviewLayout(shape: PreviewProjectShape): PreviewLayout {
  if (shape.hasScript && shape.hasNative) return "both";
  if (shape.hasNative) return "native";
  return "script";
}

/** True when the project root holds an Xcode or Gradle app project. */
export function hasNativeProjectEntries(names: readonly string[]): boolean {
  return names.some((name) =>
    /\.(?:xcodeproj|xcworkspace)$|^settings\.gradle(?:\.kts)?$/u.test(name),
  );
}

/**
 * True when the manifest declares Expo or React Native. Only declared dependencies
 * count: nothing here executes or evaluates the project, and an app.config.js is
 * never read.
 */
export function hasNativeAppDependencies(manifest: Uint8Array | string): boolean {
  const text = typeof manifest === "string" ? manifest : decodeUtf8(manifest);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return false;
  }
  if (typeof parsed !== "object" || parsed === null) return false;
  const record = parsed as { dependencies?: unknown; devDependencies?: unknown };
  for (const field of [record.dependencies, record.devDependencies]) {
    if (typeof field !== "object" || field === null) continue;
    const dependencies = field as Record<string, unknown>;
    if ("expo" in dependencies || "react-native" in dependencies) return true;
  }
  return false;
}

/** Hermes has no TextDecoder; the ASCII fallback keeps manifest parsing exact. */
function decodeUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder === "function") return new TextDecoder().decode(bytes);
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return text;
}
