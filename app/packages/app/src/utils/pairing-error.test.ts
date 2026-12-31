import { describe, expect, it } from "vitest";
import { z } from "zod";
import { pairingErrorMessage } from "./pairing-error";

describe("pairingErrorMessage", () => {
  it("never shows a schema error as JSON", () => {
    const failure = z.enum(["a"]).safeParse("b").error!;
    const message = pairingErrorMessage(failure, "fallback");
    expect(message).toContain("different version of Amble");
    expect(message).not.toContain("invalid_value");
    expect(pairingErrorMessage(new Error(failure.message), "fallback")).toBe(message);
  });

  it("turns a bounded code into a sentence and keeps a readable message", () => {
    expect(pairingErrorMessage(new Error("OWNER_HOST_UPDATE_REQUIRED"), "fallback")).toContain(
      "Devices > Add a device",
    );
    expect(pairingErrorMessage(new Error("PREVIEW_TRANSPORT_DISCONNECTED"), "x")).toContain(
      "Wi-Fi",
    );
    expect(pairingErrorMessage(new Error("Scan a new code."), "fallback")).toBe("Scan a new code.");
  });
});
