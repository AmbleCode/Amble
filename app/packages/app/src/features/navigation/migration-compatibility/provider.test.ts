import { describe, expect, it } from "vitest";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { summarizeProviderCompatibility } from "./provider";

const provider: ProviderSnapshotEntry = {
  provider: "codex",
  label: "Codex",
  enabled: true,
  status: "ready",
};
describe("truthful provider compatibility metadata", () => {
  it("uses missing capability data as unknown rather than unsupported", () => {
    expect(summarizeProviderCompatibility(provider, null)).toEqual({
      label: "Codex",
      status: "ready",
      tools: "unknown",
      model: null,
      mode: null,
    });
    expect(summarizeProviderCompatibility(null, null).status).toBe("unknown");
  });
  it("preserves not-installed, disabled and unavailable states", () => {
    expect(summarizeProviderCompatibility({ ...provider, notInstalled: true }, null).status).toBe(
      "notInstalled",
    );
    expect(summarizeProviderCompatibility({ ...provider, enabled: false }, null).status).toBe(
      "disabled",
    );
    expect(summarizeProviderCompatibility({ ...provider, status: "error" }, null).status).toBe(
      "unavailable",
    );
  });
  it("shows actual external-tool support without a loading or connection claim", () => {
    expect(
      summarizeProviderCompatibility({ ...provider, supportsMcpServers: true }, null).tools,
    ).toBe("supported");
    expect(
      summarizeProviderCompatibility({ ...provider, supportsMcpServers: false }, null).tools,
    ).toBe("unsupported");
    expect(summarizeProviderCompatibility(provider, null)).not.toHaveProperty("loaded");
    expect(summarizeProviderCompatibility(provider, null)).not.toHaveProperty("version");
  });
  it("rejects another provider's runtime metadata", () => {
    const runtime = {
      provider: "claude",
      sessionId: "session",
      model: "claude-model",
      modeId: "plan",
    };
    expect(summarizeProviderCompatibility(provider, runtime)).toMatchObject({
      model: null,
      mode: null,
    });
    expect(
      summarizeProviderCompatibility(provider, {
        ...runtime,
        provider: "codex",
        model: "gpt-model",
        modeId: "ask",
      }),
    ).toMatchObject({ model: "gpt-model", mode: "ask" });
  });
});
