import { describe, expect, it, vi } from "vitest";
import type { PluginInstallPreview } from "@getpaseo/protocol/messages";
import { pinNpmSource, reviewPluginInstall } from "./install-review.js";

const gitPreview: PluginInstallPreview = {
  id: "review",
  name: "Review",
  kind: "git",
  pin: "a".repeat(40),
  build: [["npm", "run", "build"]],
  alreadyConfigured: false,
};

function interaction(overrides: Partial<Parameters<typeof reviewPluginInstall>[2]> = {}) {
  const written: string[] = [];
  return {
    written,
    value: {
      interactive: true,
      structured: false,
      write: (text: string) => written.push(text),
      confirm: vi.fn(async () => true),
      ...overrides,
    },
  };
}

describe("reviewPluginInstall", () => {
  it("shows the preview and installs the previewed Git commit", async () => {
    const client = { previewPluginInstall: vi.fn(async () => gitPreview) };
    const ui = interaction();
    const result = await reviewPluginInstall(client, { source: "git:acme/review" }, ui.value);
    expect(result).toEqual({ outcome: "install", source: "git:acme/review", ref: "a".repeat(40) });
    expect(ui.written.join("")).toContain("npm run build");
  });

  it("pins an npm source to the previewed version", async () => {
    const client = {
      previewPluginInstall: vi.fn(async () => ({
        ...gitPreview,
        kind: "npm" as const,
        pin: "1.2.3",
      })),
    };
    const result = await reviewPluginInstall(
      client,
      { source: "npm:@acme/review@^1.0.0" },
      interaction().value,
    );
    expect(result).toEqual({ outcome: "install", source: "npm:@acme/review@1.2.3" });
  });

  it("returns declined when the person says no", async () => {
    const client = { previewPluginInstall: vi.fn(async () => gitPreview) };
    const ui = interaction({ confirm: vi.fn(async () => false) });
    expect(await reviewPluginInstall(client, { source: "git:acme/review" }, ui.value)).toEqual({
      outcome: "declined",
    });
  });

  it("does not preview or ask with --yes, structured output or no terminal", async () => {
    const client = { previewPluginInstall: vi.fn(async () => gitPreview) };
    for (const [input, ui] of [
      [{ source: "git:a/b", yes: true }, interaction().value],
      [{ source: "git:a/b" }, interaction({ structured: true }).value],
      [{ source: "git:a/b" }, interaction({ interactive: false }).value],
    ] as const) {
      expect(await reviewPluginInstall(client, input, ui)).toEqual({
        outcome: "install",
        source: "git:a/b",
      });
    }
    expect(client.previewPluginInstall).not.toHaveBeenCalled();
  });

  it("leaves a source without a pin as given", async () => {
    const client = { previewPluginInstall: vi.fn(async () => ({ ...gitPreview, pin: undefined })) };
    expect(
      await reviewPluginInstall(client, { source: "owner/review" }, interaction().value),
    ).toEqual({ outcome: "install", source: "owner/review" });
  });
});

describe("pinNpmSource", () => {
  it("replaces the spec and keeps the scope", () => {
    expect(pinNpmSource("npm:@acme/review@^1.0.0", "1.2.3")).toBe("npm:@acme/review@1.2.3");
    expect(pinNpmSource("npm:review", "2.0.0")).toBe("npm:review@2.0.0");
  });
});
