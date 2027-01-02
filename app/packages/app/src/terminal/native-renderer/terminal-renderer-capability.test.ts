// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";

import { resolveTerminalRendererSelection } from "./terminal-renderer-capability";

describe("terminal renderer capability", () => {
  it("requires input mode replay before attaching the native renderer", () => {
    expect(resolveTerminalRendererSelection({ supportsTerminalInputModeReplay: false })).toBe(
      "update-host",
    );
  });

  it("keeps the native renderer while the host has not said", () => {
    expect(resolveTerminalRendererSelection({ supportsTerminalInputModeReplay: null })).toBe(
      "native-grid",
    );
  });

  it("allows the native renderer when the daemon advertises input mode replay", () => {
    expect(resolveTerminalRendererSelection({ supportsTerminalInputModeReplay: true })).toBe(
      "native-grid",
    );
  });
});
