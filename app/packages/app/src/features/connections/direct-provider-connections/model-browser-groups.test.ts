import { describe, expect, it } from "vitest";
import type { ModelBrowserView } from "@/components/model-browser-view";
import {
  directKeyGroupLabel,
  familySourceRank,
  providerFamily,
  viewHeaderProvider,
  viewHeaderTitle,
  viewSearchKey,
} from "./model-browser-groups";

describe("model browser provider groups", () => {
  it("resolves a provider family from a source id", () => {
    expect(providerFamily("connections:opencode:opencode-go")?.id).toBe("opencode");
    expect(providerFamily("connections:opencode:opencode-zen")?.id).toBe("opencode");
    expect(providerFamily("connections:unknown:opencode")).toBeUndefined();
    expect(providerFamily("plain")).toBeUndefined();
  });

  it("ranks a family's sources by its declared order", () => {
    const family = { sourceRank: ["opencode-go", "opencode-zen"] };
    expect(familySourceRank(family, "connections:opencode:opencode-go")).toBe(0);
    expect(familySourceRank(family, "connections:opencode:opencode-zen")).toBe(1);
    expect(familySourceRank(family, "connections:opencode:other")).toBe(2);
  });

  it("names direct-key and native-account groups", () => {
    expect(directKeyGroupLabel("codex")).toBe("Codex");
    expect(directKeyGroupLabel("cli:claude")).toBe("Claude");
  });

  it("derives header text from each view kind", () => {
    const keys = {
      kind: "keys",
      sourceId: "source",
      sourceLabel: "Source",
    } as ModelBrowserView;
    const family = {
      kind: "family",
      familyId: "opencode",
      familyLabel: "OpenCode",
    } as ModelBrowserView;
    const provider = {
      kind: "provider",
      providerId: "opencode",
      providerLabel: "Provider",
    } as ModelBrowserView;

    expect(viewHeaderTitle(keys)).toBe("Source");
    expect(viewHeaderTitle(family)).toBe("OpenCode");
    expect(viewHeaderTitle(provider)).toBe("Provider");
    expect(viewHeaderTitle({ kind: "all" } as ModelBrowserView)).toBe("");

    expect(viewHeaderProvider(keys)).toBe("source");
    expect(viewHeaderProvider(family)).toBe("opencode");
    expect(viewHeaderProvider(provider)).toBe("opencode");
    expect(viewHeaderProvider({ kind: "all" } as ModelBrowserView)).toBe("");

    expect(viewSearchKey(keys)).toBe("source");
    expect(viewSearchKey(family)).toBe("opencode");
    expect(viewSearchKey(provider)).toBe("opencode");
    expect(viewSearchKey({ kind: "all" } as ModelBrowserView)).toBe("");
  });
});
