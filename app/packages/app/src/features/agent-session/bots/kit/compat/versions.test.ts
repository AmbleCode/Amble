// Shared screens are written for newer platform packages than Amble ships. The compatibility
// layer targets Amble's versions; this test holds the copies to them and fails when Amble moves a
// package the layer was written against, so the layer is reviewed with the bump.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = path.resolve(HERE, "../../upstream/base");
const APP_PACKAGE = path.resolve(HERE, "../../../../../../package.json");
const COMPAT = "@/features/agent-session/bots/kit/compat/";

/** The versions this layer was written against. */
const TARGETS: Record<string, string> = {
  expo: "57.0.",
  "react-native": "0.86.",
  "react-native-gesture-handler": "2.32.",
  "react-native-reanimated": "4.5.",
  "react-native-keyboard-controller": "1.21.",
  "react-native-svg": "15.",
  "expo-router": "57.",
};

/** Imports a copied file may not use at Amble's versions, with what to do instead. */
const UNAVAILABLE: { pattern: RegExp; why: string }[] = [
  {
    pattern:
      /from\s+["']react-native-gesture-handler["'][\s\S]*?\buse[A-Z]\w*Gesture\b|\buse(?:Tap|Pan|Pinch|Rotation|Fling|LongPress|Hover|Native|Manual)Gesture\b/,
    why: "gesture hooks are gesture-handler 3 only; use Gesture.* builders (2.x)",
  },
  { pattern: /["']@expo\/ui\/(?:swift-ui|jetpack-compose)/, why: "platform UI trees: use the kit" },
  { pattern: /["']expo-device["']/, why: "not shipped; the share-details screen is not copied" },
  { pattern: /["']expo-updates["']/, why: "not shipped; release checks are Amble's" },
  { pattern: /["']@noble\/curves/, why: "refused: only the declined security floor uses it" },
  { pattern: /["']react-native-enriched-markdown["']/, why: "the chat body is Amble's" },
  { pattern: /["']tailwind-(?:variants|merge)["']/, why: "route through compat/variants" },
];

function listFiles(folder: string): string[] {
  return readdirSync(folder).flatMap((entry) => {
    const full = path.join(folder, entry);
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  });
}

function compatFile(specifier: string): boolean {
  const target = path.join(HERE, specifier.slice(COMPAT.length));
  return [".ts", ".tsx", "/index.ts", "/index.tsx"].some((ending) =>
    existsSync(`${target}${ending}`),
  );
}

describe("shared sources at Amble's versions", () => {
  it("are checked against the package versions Amble ships", () => {
    const manifest = JSON.parse(readFileSync(APP_PACKAGE, "utf8")) as {
      dependencies: Record<string, string>;
    };
    const drifted = Object.entries(TARGETS)
      .filter(
        ([name, prefix]) => !manifest.dependencies[name]?.replace(/^[~^]/, "").startsWith(prefix),
      )
      .map(
        ([name, prefix]) => `${name}: ${manifest.dependencies[name]} (layer targets ${prefix}x)`,
      );
    expect(drifted).toEqual([]);
  });

  it("use no API missing at those versions, and only compat modules that exist", () => {
    const problems: string[] = [];
    for (const file of listFiles(BASE).filter((entry) => /\.(ts|tsx)$/.test(entry))) {
      if (/(?:layout|names)\.test\.ts$/.test(file)) continue;
      const source = readFileSync(file, "utf8");
      const label = path.relative(BASE, file);
      for (const { pattern, why } of UNAVAILABLE) {
        if (pattern.test(source)) problems.push(`${label}: ${why}`);
      }
      for (const match of source.matchAll(
        /["'](@\/features\/agent-session\/bots\/kit\/compat\/[^"']+)["']/g,
      )) {
        if (!compatFile(match[1]!)) problems.push(`${label}: no compat module ${match[1]}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("recognise what they refuse", () => {
    const sample = 'import { useTapGesture } from "react-native-gesture-handler";';
    expect(UNAVAILABLE.some(({ pattern }) => pattern.test(sample))).toBe(true);
    expect(
      UNAVAILABLE.some(({ pattern }) =>
        pattern.test('import { Gesture } from "react-native-gesture-handler";'),
      ),
    ).toBe(false);
    expect(compatFile(`${COMPAT}expo-router`)).toBe(true);
    expect(compatFile(`${COMPAT}expo-ui/community/menu`)).toBe(true);
    expect(compatFile(`${COMPAT}heroui/text-field`)).toBe(true);
    expect(compatFile(`${COMPAT}heroui/nothing`)).toBe(false);
  });
});
