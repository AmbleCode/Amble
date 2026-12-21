import { expect, test } from "vitest";
import { DAEMON_PERMISSIONS } from "@getpaseo/protocol/messages";
import { OWNER_PERMISSIONS } from "./owner-permissions.js";

test("paired Owner devices never receive Hub execution or app sharing", () => {
  expect(OWNER_PERMISSIONS).not.toContain("hub.execute");
  expect(OWNER_PERMISSIONS).not.toContain("app.share");
  expect([...OWNER_PERMISSIONS].sort()).toEqual(
    DAEMON_PERMISSIONS.filter(
      (permission) => permission !== "app.share" && permission !== "hub.execute",
    ).sort(),
  );
});
