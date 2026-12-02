// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import {
  BUILTIN_PROVIDER_ICON_NAMES,
  KNOWN_PROVIDER_ICON_NAMES,
  TERMINAL_PROFILE_ICON_NAMES,
} from "@getpaseo/protocol/provider-icon-names";
import { NATIVE_ACCOUNT_PROVIDERS } from "@getpaseo/protocol/native-cli-accounts";
import { ACP_PROVIDER_CATALOG } from "@/data/acp-provider-catalog";
import { resolveProviderIconName, replaceProviderSnapshotIcons } from "./provider-icon-name";

describe("resolveProviderIconName", () => {
  it("returns the built-in identifier for known provider ids", () => {
    expect(resolveProviderIconName("kiro")).toEqual({ kind: "builtin", id: "kiro" });
    expect(resolveProviderIconName("claude")).toEqual({ kind: "builtin", id: "claude" });
    expect(resolveProviderIconName("omp")).toEqual({ kind: "builtin", id: "omp" });
    expect(resolveProviderIconName("minimax")).toEqual({ kind: "builtin", id: "minimax" });
  });

  it("returns the catalog identifier for ACP catalog provider ids that ship an icon", () => {
    expect(resolveProviderIconName("amp-acp")).toEqual({ kind: "catalog", id: "amp-acp" });
    expect(resolveProviderIconName("devin")).toEqual({ kind: "catalog", id: "devin" });
    expect(resolveProviderIconName("gemini")).toEqual({ kind: "catalog", id: "gemini" });
    expect(resolveProviderIconName("gjc")).toEqual({ kind: "catalog", id: "gjc" });
    expect(resolveProviderIconName("hermes")).toEqual({ kind: "catalog", id: "hermes" });
    expect(resolveProviderIconName("traecli")).toEqual({ kind: "catalog", id: "traecli" });
  });

  it("falls back to the bot icon for unknown custom providers", () => {
    expect(resolveProviderIconName("custom-claude-profile")).toEqual({ kind: "bot" });
  });

  it.each([
    ["connections:claude", { kind: "builtin", id: "claude" }],
    ["cli:gemini", { kind: "catalog", id: "gemini" }],
    ["cli:opencode:opencode-go", { kind: "builtin", id: "opencode" }],
    ["automatic-key-source:connections:claude", { kind: "builtin", id: "claude" }],
    ["direct-key-source:connections:opencode:opencode-go", { kind: "builtin", id: "opencode" }],
    ["provider-family:opencode", { kind: "builtin", id: "opencode" }],
  ] as const)("resolves the provider behind the %s source id", (provider, expected) => {
    expect(resolveProviderIconName(provider)).toEqual(expected);
  });

  it.each([
    ["anthropic", "claude"],
    ["openai", "codex"],
    ["google", "gemini"],
    ["xai", "grok"],
    ["kimi-coding", "kimi"],
    ["minimax-cn", "minimax"],
    ["zai", "glm-acp-agent"],
    ["mistral", "mistral-vibe"],
    ["opencode-zen", "opencode"],
    ["opencode-go", "opencode"],
    ["opencode-provider-anthropic", "opencode"],
    ["opencode-provider-deepseek", "opencode"],
  ])("uses the %s source's %s brand mark for a saved API key", (source, mark) => {
    expect(resolveProviderIconName(source)).toEqual(resolveProviderIconName(mark));
    expect(resolveProviderIconName(source).kind).not.toBe("bot");
  });

  it.each(NATIVE_ACCOUNT_PROVIDERS)(
    "gives the %s native account provider a bundled mark",
    (provider) => {
      expect(resolveProviderIconName(`cli:${provider}`).kind).not.toBe("bot");
    },
  );

  it.each(["claude", "codex", "copilot", "omp", "opencode", "pi"] as const)(
    "uses the %s mark for an opaque native account ID",
    (source) => {
      replaceProviderSnapshotIcons("account-host", [
        { provider: "opaque-account", cliAccountSource: source },
      ]);

      expect(resolveProviderIconName("opaque-account", "account-host")).toEqual({
        kind: "builtin",
        id: source,
      });
      expect(resolveProviderIconName("opaque-account", "other-host")).toEqual({ kind: "bot" });
    },
  );

  it.each([
    ["claude", "claude"],
    ["codex", "codex"],
    ["opencode-zen", "opencode"],
    ["opencode-go", "opencode"],
  ])("uses the %s mark for a saved API key", (source, icon) => {
    replaceProviderSnapshotIcons("key-host", [{ provider: "opaque-key", directKeySource: source }]);

    expect(resolveProviderIconName("opaque-key", "key-host")).toEqual({
      kind: "builtin",
      id: icon,
    });
  });

  it("uses the OpenCode mark for an OpenCode single-key source profile", () => {
    replaceProviderSnapshotIcons("opencode-source-host", [
      { provider: "opaque-key", directKeySource: "opencode-provider-deepseek" },
    ]);

    expect(resolveProviderIconName("opaque-key", "opencode-source-host")).toEqual({
      kind: "builtin",
      id: "opencode",
    });
  });

  it("resolves a native account's catalog mark", () => {
    replaceProviderSnapshotIcons("catalog-account-host", [
      { provider: "opaque-account", cliAccountSource: "gemini" },
    ]);

    expect(resolveProviderIconName("opaque-account", "catalog-account-host")).toEqual({
      kind: "catalog",
      id: "gemini",
    });
  });

  it("preserves an explicit profile icon and otherwise uses its source's snapshot icon", () => {
    replaceProviderSnapshotIcons("source-icon-host", [
      { provider: "key-source", iconSvg: "source-svg" },
      { provider: "opaque-key", directKeySource: "key-source" },
      { provider: "custom-key", directKeySource: "key-source", iconSvg: "custom-svg" },
    ]);

    expect(resolveProviderIconName("opaque-key", "source-icon-host")).toEqual({
      kind: "svg",
      svg: "source-svg",
    });
    expect(resolveProviderIconName("custom-key", "source-icon-host")).toEqual({
      kind: "svg",
      svg: "custom-svg",
    });
  });

  it("retires account identities when a host snapshot replaces them", () => {
    replaceProviderSnapshotIcons("retired-account-host", [
      { provider: "opaque-account", cliAccountSource: "codex" },
    ]);
    replaceProviderSnapshotIcons("retired-account-host", [{ provider: "opaque-account" }]);

    expect(resolveProviderIconName("opaque-account", "retired-account-host")).toEqual({
      kind: "bot",
    });
  });

  it("resolves a snapshot SVG for a custom provider", () => {
    const svg = '<svg viewBox="0 0 24 24"><path d="M4 4h16v16H4z" /></svg>';

    replaceProviderSnapshotIcons("snapshot-test", [
      { provider: "snapshot-provider", iconSvg: svg },
    ]);
    expect(resolveProviderIconName("snapshot-provider", "snapshot-test")).toEqual({
      kind: "svg",
      svg,
    });
  });
});

describe("known provider icon names", () => {
  it("includes every ACP catalog entry that ships an icon", () => {
    const known = new Set(KNOWN_PROVIDER_ICON_NAMES);
    for (const entry of ACP_PROVIDER_CATALOG) {
      if (entry.iconSvg) {
        expect(known).toContain(entry.id);
      }
    }
  });

  it("only lists ACP icon ids that have a catalog entry with an icon", () => {
    const builtin = new Set(BUILTIN_PROVIDER_ICON_NAMES);
    const terminalOnly = new Set(TERMINAL_PROFILE_ICON_NAMES);
    const catalogIdsWithIcons = new Set(
      ACP_PROVIDER_CATALOG.filter((entry) => entry.iconSvg).map((entry) => entry.id),
    );
    for (const name of KNOWN_PROVIDER_ICON_NAMES) {
      if (!builtin.has(name) && !terminalOnly.has(name)) {
        expect(catalogIdsWithIcons).toContain(name);
      }
    }
  });
});
