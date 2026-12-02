import { describe, expect, it, vi } from "vitest";
import { providerReleaseSafety } from "./provider-release-safety.js";

const base = { closed: false, resumable: true };

describe("provider release safety", () => {
  it("answers safe when the provider can stop its idle runtime", async () => {
    const canStopRuntime = vi.fn(async () => true);
    await expect(providerReleaseSafety({ ...base, canStopRuntime })).resolves.toBe("safe");
    expect(canStopRuntime).toHaveBeenCalledOnce();
  });

  it("answers busy while the provider refuses to stop", async () => {
    await expect(
      providerReleaseSafety({ ...base, canStopRuntime: async () => false }),
    ).resolves.toBe("busy");
  });

  it("answers unknown for a closed session or one that cannot resume", async () => {
    const canStopRuntime = vi.fn(async () => true);
    await expect(providerReleaseSafety({ ...base, closed: true, canStopRuntime })).resolves.toBe(
      "unknown",
    );
    await expect(
      providerReleaseSafety({ ...base, resumable: false, canStopRuntime }),
    ).resolves.toBe("unknown");
    expect(canStopRuntime).not.toHaveBeenCalled();
  });

  it("answers unknown when the probe fails", async () => {
    await expect(
      providerReleaseSafety({
        ...base,
        canStopRuntime: async () => {
          throw new Error("provider gone");
        },
      }),
    ).resolves.toBe("unknown");
  });
});
