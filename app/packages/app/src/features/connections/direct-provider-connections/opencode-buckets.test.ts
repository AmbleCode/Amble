import { describe, expect, test } from "vitest";
import type { ProviderApiKeyEntry as ProviderKeyEntry } from "@getpaseo/protocol/provider-keys";
import {
  openCodeAccountBuckets,
  openCodeBucketForSource,
  openCodeKeyEntries,
} from "./opencode-buckets";

function entry(overrides: Partial<ProviderKeyEntry>): ProviderKeyEntry {
  return {
    id: "direct-key-work",
    provider: "opencode-go",
    name: "Work",
    enabled: true,
    ...overrides,
  } as ProviderKeyEntry;
}

describe("OpenCode account buckets", () => {
  test("advertises only host-supported Go and Zen pools in product order", () => {
    expect(openCodeAccountBuckets(["opencode-zen", "groq", "opencode-go"])).toEqual([
      expect.objectContaining({ id: "opencode-go", label: "OpenCode Go" }),
      expect.objectContaining({ id: "opencode-zen", label: "OpenCode Zen" }),
    ]);
    expect(openCodeAccountBuckets(["groq"])).toEqual([]);
  });

  test("maps key sources and native services to the same bucket", () => {
    expect(openCodeBucketForSource("opencode-go")?.label).toBe("OpenCode Go");
    expect(openCodeBucketForSource("opencode")?.label).toBe("OpenCode Zen");
    expect(openCodeBucketForSource("opencode-zen")?.label).toBe("OpenCode Zen");
    expect(openCodeBucketForSource("groq")).toBeUndefined();
  });

  test("keeps saved keys and native accounts in separate rows per bucket", () => {
    const go = openCodeAccountBuckets(["opencode-go", "opencode-zen"])[0]!;
    const zen = openCodeAccountBuckets(["opencode-go", "opencode-zen"])[1]!;
    const entries = [
      entry({ id: "go-one", provider: "opencode-go" }),
      entry({ id: "zen-one", provider: "opencode-zen" }),
    ];
    expect(openCodeKeyEntries(entries, go).map((row) => row.id)).toEqual(["go-one"]);
    expect(openCodeKeyEntries(entries, zen).map((row) => row.id)).toEqual(["zen-one"]);
  });
});
