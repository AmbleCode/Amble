// The class table is closed: every class the shared screens use resolves onto Amble's roles and
// scales, the arbitrary values are exactly the listed ones, and nothing else resolves.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { darkTheme, lightTheme, THEME_OPTIONS } from "@/styles/theme";
import { botsColor, SHARED_SOURCE_COLORS } from "../tokens";
import { iconRole } from "../components/icon";
import {
  ARBITRARY_TOKENS,
  CLASS_TOKENS,
  resolveClassName,
  resolveClassToken,
  unknownClasses,
  withAlpha,
} from "./class-table";
import * as icons from "./icons";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = path.resolve(HERE, "../../upstream/base");

/** The arbitrary values the shared screens use; each is allowed on purpose. */
const ALLOWED_ARBITRARY = [
  "border-[4.5px]",
  "leading-[14px]",
  "leading-[18px]",
  "leading-[21px]",
  "leading-[22px]",
  "leading-[34px]",
  "leading-[40px]",
  "max-w-[160px]",
  "max-w-[440px]",
  "max-w-[480px]",
  "max-w-[85%]",
  "min-h-[52px]",
  "min-w-[76px]",
  "pl-[22px]",
  "pt-[3px]",
  "py-[3px]",
  "rounded-[10px]",
  "rounded-[3px]",
  "rounded-[5px]",
  "rounded-r-[4px]",
  "text-[11px]",
  "text-[13px]",
  "text-[15px]",
  "text-[17px]",
  "text-[28px]",
];

/** The icon colors shared screens pass as `accent-<color>`. */
const ACCENT_COLORS = [
  "accent-accent-foreground",
  "accent-background",
  "accent-danger",
  "accent-danger-foreground",
  "accent-foreground",
  "accent-muted",
  "accent-success",
  "accent-success-foreground",
  "accent-warning",
];

function listFiles(folder: string): string[] {
  return readdirSync(folder).flatMap((entry) => {
    const full = path.join(folder, entry);
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  });
}

/** Class names in a shared source: `className`/`*ClassName` strings and `cn()`/`tv()` strings. */
function classesIn(source: string): string[] {
  const found: string[] = [];
  for (const match of source.matchAll(/[A-Za-z]*[cC]lassName=\{?\s*["'`]([^"'`]*)["'`]/g)) {
    found.push(...match[1]!.split(/\s+/));
  }
  for (const call of source.matchAll(/\b(?:cn|tv)\(([\s\S]*?)\)/g)) {
    for (const literal of call[1]!.matchAll(/["'`]([^"'`$]*)["'`]/g)) {
      found.push(...literal[1]!.split(/\s+/));
    }
  }
  return found.filter((token) => token && !token.includes("${"));
}

describe("the class table", () => {
  it("resolves every listed class in every theme", () => {
    expect(new Set(CLASS_TOKENS).size).toBe(CLASS_TOKENS.length);
    for (const option of THEME_OPTIONS) {
      if (!("theme" in option)) continue;
      for (const token of CLASS_TOKENS) {
        const resolved = resolveClassToken(option.theme, token);
        expect(resolved, `${option.name} ${token}`).toBeDefined();
        expect(Object.keys(resolved!.style).length, token).toBeGreaterThan(0);
      }
    }
  });

  it("allows exactly the listed arbitrary values, each on an Amble step where one exists", () => {
    expect([...ARBITRARY_TOKENS].sort()).toEqual(ALLOWED_ARBITRARY);
    const theme = lightTheme;
    expect(resolveClassName(theme, "text-[13px]").fontSize).toBe(theme.fontSize.base);
    expect(resolveClassName(theme, "text-[15px]").fontSize).toBe(theme.fontSize.content);
    expect(resolveClassName(theme, "text-[17px]").fontSize).toBe(theme.fontSize.xl);
    expect(resolveClassName(theme, "rounded-[10px]").borderRadius).toBe(theme.borderRadius.lg);
    expect(resolveClassName(theme, "border-[4.5px]").borderWidth).toBe(theme.borderWidth[2]);
    expect(resolveClassName(theme, "max-w-[85%]").maxWidth).toBe("85%");
    expect(resolveClassName(theme, "min-h-[52px]").minHeight).toBe(52);
  });

  it("resolves nothing outside the table", () => {
    const outside = [
      "bg-red-500",
      "text-[12px]",
      "dark:bg-surface",
      "p-[7px]",
      "bg-primary",
      "hover:bg-fill",
    ];
    expect(unknownClasses(outside.join(" "))).toEqual(outside);
    for (const token of outside) expect(resolveClassToken(lightTheme, token)).toBeUndefined();
    expect(resolveClassName(lightTheme, "bg-red-500 p-[7px]")).toEqual({});
  });

  it("reads the shared screens' color names with their own meaning", () => {
    for (const theme of [lightTheme, darkTheme]) {
      expect(resolveClassName(theme, "bg-accent").backgroundColor).toBe(
        botsColor(theme, "primary"),
      );
      expect(resolveClassName(theme, "text-muted").color).toBe(
        botsColor(theme, "muted-foreground"),
      );
      expect(resolveClassName(theme, "bg-fill").backgroundColor).toBe(botsColor(theme, "muted"));
      expect(resolveClassName(theme, "bg-surface").backgroundColor).toBe(botsColor(theme, "card"));
      expect(resolveClassName(theme, "border-focus").borderColor).toBe(botsColor(theme, "ring"));
      expect(resolveClassName(theme, "bg-danger/10").backgroundColor).toBe(
        withAlpha(botsColor(theme, "destructive"), 0.1),
      );
    }
    expect(withAlpha("rgba(0, 0, 0, 0.5)", 0.5)).toBe("rgba(0, 0, 0, 0.25)");
    expect(withAlpha("#ffffff", 0.25)).toBe("rgba(255, 255, 255, 0.25)");
  });

  it("puts spacing, type and corners on the app's scales and keeps later classes winning", () => {
    const theme = lightTheme;
    expect(resolveClassName(theme, "gap-2 px-4 py-2.5")).toEqual({
      gap: theme.spacing[2],
      paddingHorizontal: theme.spacing[4],
      paddingVertical: theme.spacing[3],
    });
    expect(resolveClassName(theme, "text-sm").fontSize).toBe(theme.fontSize.base);
    expect(resolveClassName(theme, "text-xs").fontSize).toBe(theme.fontSize.sm);
    expect(resolveClassName(theme, "text-base").fontSize).toBe(theme.fontSize.content);
    expect(resolveClassName(theme, "font-semibold").fontWeight).toBe(theme.fontWeight.medium);
    expect(resolveClassName(theme, "rounded-lg").borderRadius).toBe(theme.borderRadius.lg);
    expect(resolveClassName(theme, "size-8")).toEqual({ width: 32, height: 32 });
    expect(resolveClassName(theme, "-ml-5").marginLeft).toBe(-theme.spacing[6]);
    expect(resolveClassName(theme, "opacity-40 opacity-60").opacity).toBe(0.6);
  });

  it("applies active: classes only while pressed and disabled: only while disabled", () => {
    const theme = lightTheme;
    const className = "bg-surface active:bg-fill disabled:opacity-100 opacity-40";
    expect(resolveClassName(theme, className).backgroundColor).toBe(botsColor(theme, "card"));
    expect(resolveClassName(theme, className, "active").backgroundColor).toBe(
      botsColor(theme, "muted"),
    );
    expect(resolveClassName(theme, className).opacity).toBe(0.4);
    expect(resolveClassName(theme, className, "disabled").opacity).toBe(0.4);
    expect(resolveClassName(theme, "disabled:opacity-100", "disabled").opacity).toBe(1);
  });

  it("colors every icon color the shared screens use", () => {
    for (const color of ACCENT_COLORS) {
      const name = color.slice("accent-".length);
      expect(name in SHARED_SOURCE_COLORS, color).toBe(true);
      expect(iconRole(color)).toBe(SHARED_SOURCE_COLORS[name as keyof typeof SHARED_SOURCE_COLORS]);
    }
    expect(iconRole("accent-muted")).toBe("muted-foreground");
    expect(iconRole("accent-accent-foreground")).toBe("primary-foreground");
    expect(iconRole("accent-danger-foreground")).toBe("status-foreground");
  });

  it("resolves every class and icon used by the copied sources", () => {
    const sources = listFiles(BASE).filter(
      (file) => /\.(ts|tsx)$/.test(file) && !/\.test\.tsx?$/.test(file),
    );
    const unresolved: string[] = [];
    const missingIcons: string[] = [];
    for (const file of sources) {
      const source = readFileSync(file, "utf8");
      for (const token of unknownClasses(classesIn(source).join(" "))) {
        unresolved.push(`${path.relative(BASE, file)}: ${token}`);
      }
      for (const name of source.match(/\bIcon[A-Z][A-Za-z0-9]*\b/g) ?? []) {
        // `IconButton` is a kit component that starts with the same word, not an icon.
        if (name === "IconButton") continue;
        if (/\bfrom\s+["'][^"']*icons["']/.test(source) && !(name in icons)) {
          missingIcons.push(`${path.relative(BASE, file)}: ${name}`);
        }
      }
    }
    expect(unresolved).toEqual([]);
    expect([...new Set(missingIcons)]).toEqual([]);
  });

  it("reads classes the way the copied sources write them", () => {
    const sample = [
      '<View className="flex-1 gap-2" contentContainerClassName="px-4" />',
      'cn("rounded-lg", ready && "bg-fill")',
    ].join("\n");
    expect(classesIn(sample)).toEqual(["flex-1", "gap-2", "px-4", "rounded-lg", "bg-fill"]);
  });
});
