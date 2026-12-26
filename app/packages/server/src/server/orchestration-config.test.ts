import { describe, expect, it } from "vitest";
import type { MutableDaemonConfig } from "@getpaseo/protocol/messages";
import { resolveOrchestrationSelection } from "./orchestration-config.js";

function makeConfig(
  orchestration: MutableDaemonConfig["orchestration"],
): Pick<MutableDaemonConfig, "orchestration"> {
  return { orchestration };
}

describe("resolveOrchestrationSelection", () => {
  it("returns a disabled empty selection for missing config", () => {
    expect(resolveOrchestrationSelection(null)).toEqual({
      enabled: false,
      orchestrator: null,
      subAgents: [],
    });
    expect(resolveOrchestrationSelection(undefined)).toEqual({
      enabled: false,
      orchestrator: null,
      subAgents: [],
    });
  });

  it("serves the sub-agents and ignores a saved orchestrator model", () => {
    expect(
      resolveOrchestrationSelection(
        makeConfig({
          enabled: true,
          orchestrator: { provider: "codex", model: "gpt-5.4" },
          subAgents: [{ provider: "claude", model: "opus" }],
        }),
      ),
    ).toEqual({
      enabled: true,
      orchestrator: null,
      subAgents: [{ provider: "claude", model: "opus" }],
    });
  });

  it("hides saved models while disabled and restores them when enabled", () => {
    const orchestration = {
      enabled: false,
      orchestrator: { provider: "codex", model: "gpt-5.4" },
      subAgents: [{ provider: "claude", model: "opus" }],
    };

    expect(resolveOrchestrationSelection(makeConfig(orchestration))).toEqual({
      enabled: false,
      orchestrator: null,
      subAgents: [],
    });
    expect(resolveOrchestrationSelection(makeConfig({ ...orchestration, enabled: true }))).toEqual({
      ...orchestration,
      enabled: true,
      orchestrator: null,
    });
    expect(orchestration.subAgents).toEqual([{ provider: "claude", model: "opus" }]);
  });

  it("drops blank refs instead of serving them to agents", () => {
    expect(
      resolveOrchestrationSelection(
        makeConfig({
          enabled: true,
          orchestrator: { provider: " ", model: "gpt-5.4" },
          subAgents: [
            { provider: "codex", model: "  " },
            { provider: "claude", model: "opus" },
          ],
        }),
      ),
    ).toEqual({
      enabled: true,
      orchestrator: null,
      subAgents: [{ provider: "claude", model: "opus" }],
    });
  });
});
