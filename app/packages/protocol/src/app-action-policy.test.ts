import { expect, test } from "vitest";
import { HostRemoteAccessSchema, MutableDaemonConfigPatchSchema } from "./messages.js";

test.each(["shareApp", "publish"] as const)(
  "%s is optional and accepts Owner or Developer, never Viewer",
  (capability) => {
    expect(HostRemoteAccessSchema.parse({})).toEqual({});
    for (const minimumRole of ["owner", "developer"])
      expect(
        MutableDaemonConfigPatchSchema.safeParse({
          features: {
            remoteAccess: {
              [capability]: { enabled: true, minimumRole },
            },
          },
        }).success,
      ).toBe(true);
    for (const minimumRole of ["viewer", "admin", ""])
      expect(
        HostRemoteAccessSchema.safeParse({ [capability]: { enabled: true, minimumRole } }).success,
      ).toBe(false);
  },
);
