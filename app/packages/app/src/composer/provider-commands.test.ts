import { describe, expect, it } from "vitest";
import { composerSubmissionText, isImmediateProviderCommand } from "./provider-commands";

const supported = {
  goalSupported: false,
  commands: [{ name: "goal", kind: "command" }],
  hasAttachments: false,
};

describe("provider control command admission", () => {
  it.each(["/goal ship the app", "  /goal pause  ", "/goal clear", "/goal resume\n", "/goal"])(
    "admits advertised native %s",
    (text) => {
      expect(isImmediateProviderCommand({ ...supported, text })).toBe(true);
      expect(composerSubmissionText(text)).toBe(text);
    },
  );
  it("admits metadata-confirmed goals without a command catalog", () => {
    expect(
      isImmediateProviderCommand({
        ...supported,
        commands: [],
        goalSupported: true,
        text: "/goal pause",
      }),
    ).toBe(true);
  });
  it("requires provider support rather than a slash prefix or skill", () => {
    for (const commands of [[], [{ name: "goal", kind: "skill" }], [{ name: "goal" }]]) {
      expect(isImmediateProviderCommand({ ...supported, commands, text: "/goal pause" })).toBe(
        false,
      );
    }
    for (const text of [
      "/goals clear",
      "/goalkeeper",
      "/goal/clear",
      "Explain /goal pause",
      "/unknown",
      "/clear",
    ]) {
      expect(isImmediateProviderCommand({ ...supported, goalSupported: true, text })).toBe(false);
    }
  });
  it("does not reclassify attached images, files or external content as control commands", () => {
    expect(
      isImmediateProviderCommand({ ...supported, text: "/goal clear", hasAttachments: true }),
    ).toBe(false);
    expect(
      isImmediateProviderCommand({ ...supported, text: "/goal clear", hasExternalContent: true }),
    ).toBe(false);
  });
  it("allows advertised compact while retaining ordinary trim behavior", () => {
    expect(
      isImmediateProviderCommand({
        ...supported,
        commands: [{ name: "compact", kind: "command" }],
        text: "/compact",
      }),
    ).toBe(true);
    expect(composerSubmissionText("  ordinary input  ")).toBe("ordinary input");
    expect(composerSubmissionText("  /tmp/file.ts  ")).toBe("/tmp/file.ts");
  });
});
