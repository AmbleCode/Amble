// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it, vi } from "vitest";
import { runStartup } from "./run-startup";

describe("runStartup", () => {
  it("runs initialization and root registration in the declared order", () => {
    const order: string[] = [];
    const onFailure = vi.fn();

    runStartup(
      [
        { name: "crypto", run: () => order.push("crypto") },
        { name: "styles", run: () => order.push("styles") },
        { name: "app-root", run: () => order.push("app-root") },
      ],
      onFailure,
    );

    expect(order).toEqual(["crypto", "styles", "app-root"]);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it("reveals the failing import stage and does not register a partial app root", () => {
    const error = new Error("import failed");
    const registerRoot = vi.fn();
    const onFailure = vi.fn();

    runStartup(
      [
        { name: "crypto", run: vi.fn() },
        {
          name: "styles",
          run: () => {
            throw error;
          },
        },
        { name: "app-root", run: registerRoot },
      ],
      onFailure,
    );

    expect(onFailure).toHaveBeenCalledExactlyOnceWith({ name: "styles", error });
    expect(registerRoot).not.toHaveBeenCalled();
  });
});
