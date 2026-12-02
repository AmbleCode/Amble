import { expect, test } from "vitest";
import { desktopComputerName } from "./computer-name";

test("uses the workspace computer name ahead of a raw server_info hostname", () => {
  expect(
    desktopComputerName(
      {
        serverId: "host-1",
        label: "Robinson's MacBook Air",
        hostname: "Robinsons-MacBook-Air.local",
      },
      "Robinsons-MacBook-Air.local",
    ),
  ).toBe("Robinson's MacBook Air");
});

test("humanizes a raw hostname when the saved host profile is not available yet", () => {
  expect(desktopComputerName(null, "Robinsons-MacBook-Air.local")).toBe("Robinson's MacBook Air");
  expect(desktopComputerName(null, null)).toBe("Computer");
});

test("keeps the live server name when the saved profile has no usable name", () => {
  expect(desktopComputerName({ serverId: "host-1", label: "host-1" }, "Studio Mac")).toBe(
    "Studio Mac",
  );
});
