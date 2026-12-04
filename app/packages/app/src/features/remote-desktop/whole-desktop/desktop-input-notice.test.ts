import { describe, expect, test } from "vitest";
import { desktopInputNoticeText } from "./desktop-input-notice";

describe("desktopInputNoticeText", () => {
  test("the secure desktop says the prompt is Windows' and the host cannot show it", () => {
    const text = desktopInputNoticeText("secure-desktop");
    expect(text).toContain("administrator prompt");
    expect(text).toContain("isn't set up to show it remotely");
    expect(text).toContain("input is paused");
  });

  test("an elevated window says Windows blocks input instead of blaming the connection", () => {
    const text = desktopInputNoticeText("administrator-window");
    expect(text).toContain("running as administrator");
    expect(text).toContain("can't click or type");
    expect(text).not.toContain("connection");
  });
});
