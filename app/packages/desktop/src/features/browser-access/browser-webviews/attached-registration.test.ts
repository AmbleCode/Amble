import { describe, expect, it } from "vitest";
import { readAttachedBrowserInput } from "./attached-registration.js";
import { getPaseoBrowserIdForWebContents, registerAttachedPaseoBrowser } from "./index.js";

// The four fields app/packages/app/src/desktop/browser/resident-webviews.ts sends on did-attach.
const FROM_APP_PAGE = {
  browserId: "browser-1",
  serverId: "server-1",
  workspaceId: "workspace-1",
  webContentsId: 41,
};

describe("registering an Amble browser tab", () => {
  it("registers a tab from exactly what the app page sends", () => {
    const input = readAttachedBrowserInput(FROM_APP_PAGE);
    expect(input).toEqual(FROM_APP_PAGE);

    const sender = { id: 1, isDestroyed: () => false };
    const profileSession = {};
    const guest = {
      id: 41,
      isDestroyed: () => false,
      hostWebContents: sender,
      session: profileSession,
      once: () => {},
    };
    expect(
      registerAttachedPaseoBrowser({
        ...input!,
        sender,
        profileSession,
        findWebContents: () => guest,
      }),
    ).toBe(true);
    expect(getPaseoBrowserIdForWebContents(guest)).toBe("browser-1");
  });

  it.each([
    null,
    {},
    { ...FROM_APP_PAGE, browserId: " " },
    { ...FROM_APP_PAGE, serverId: undefined },
    { ...FROM_APP_PAGE, workspaceId: undefined },
    { ...FROM_APP_PAGE, webContentsId: -1 },
  ])("rejects a malformed registration %#", (input) => {
    expect(readAttachedBrowserInput(input)).toBeNull();
  });
});
