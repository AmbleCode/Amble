import { describe, expect, it } from "vitest";
import { resolvePaneSessionProfile } from "./session-profile";

const PROFILE = "11111111-1111-4111-8111-111111111111";

describe("browser tab session profile", () => {
  it("routes a named profile like any other tab", () => {
    expect(
      resolvePaneSessionProfile({ profileId: PROFILE, profileSlug: "default" }, false),
    ).toEqual({ keepsLocalSession: false, profileSlug: PROFILE });
  });

  it("keeps the saved slug for a tab without a named profile", () => {
    expect(resolvePaneSessionProfile({ profileId: "default", profileSlug: "work" }, false)).toEqual(
      {
        keepsLocalSession: false,
        profileSlug: "work",
      },
    );
  });

  it("keeps private previews and the app-only viewer on this computer", () => {
    expect(
      resolvePaneSessionProfile(
        { profilePartition: "persist:amble-private-preview-a", profileSlug: "default" },
        false,
      ).keepsLocalSession,
    ).toBe(true);
    expect(resolvePaneSessionProfile(null, true).keepsLocalSession).toBe(true);
  });
});
