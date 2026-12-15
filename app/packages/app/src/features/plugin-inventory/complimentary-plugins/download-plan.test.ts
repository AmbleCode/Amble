import { describe, expect, test } from "vitest";
import { decideAddonDownloads } from "./download-plan";

const both = { "amble-design": true, "video-editor": true };
const actions = (decisions: ReturnType<typeof decideAddonDownloads>) =>
  Object.fromEntries(decisions.map((decision) => [decision.id, decision.action]));

describe("first-run plugin installs", () => {
  test("installs every chosen plugin this computer lacks", () => {
    expect(actions(decideAddonDownloads({ chosen: both, installedIds: new Set() }))).toEqual({
      "amble-design": "install",
      "video-editor": "install",
    });
  });

  test("skips a plugin turned off, and never touches one already installed", () => {
    expect(
      actions(
        decideAddonDownloads({
          chosen: { "amble-design": false, "video-editor": true },
          installedIds: new Set(["video-editor"]),
        }),
      ),
    ).toEqual({ "amble-design": "skip", "video-editor": "installed" });
  });
});
