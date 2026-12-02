import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const androidSource = (name: string) =>
  readFileSync(
    new URL(
      `../../../../modules/amble-client-preview/android/src/main/java/org/amble/preview/${name}`,
      import.meta.url,
    ),
    "utf8",
  );

describe("Android preview diagnostic boundary", () => {
  it("keeps generated-app console evidence non-textual and session-salted", () => {
    const activity = androidSource("PreviewActivity.java");
    const diagnosticSerializer = activity.slice(
      activity.indexOf("private void diagnostic("),
      activity.indexOf("private String fingerprint("),
    );

    expect(activity).toContain("digest.update(diagnosticSalt)");
    expect(activity).toContain("Math.min(10_000_000,value.length()),fingerprint(value)");
    expect(diagnosticSerializer).not.toMatch(/putString\("(?:message|url|sourceText)"/);
  });

  it("admits only fixed structured fields at the main-process IPC boundary", () => {
    const broker = androidSource("PreviewBroker.java");

    expect(broker).toContain("case DIAGNOSTIC:");
    expect(broker).toContain("GENERATED_APP_CONSOLE_ERROR");
    expect(broker).toContain('Arrays.asList("line","status","nativeErrorCode","messageLength")');
    expect(broker).toContain("value<0||value>10_000_000");
    expect(broker).not.toMatch(/event\.put\("(?:message|url|sourceText)"/);
  });
});
