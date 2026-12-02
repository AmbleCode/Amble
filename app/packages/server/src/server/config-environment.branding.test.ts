import { expect, test } from "vitest";
import { configurationEnvironment, daemonLaunchEnvironment } from "./config-environment.js";
import { resolveAmbleHomePath } from "./amble-home.js";

test.each(["managed", "deployment"] as const)(
  "%s launches emit the selected canonical home and compatibility alias without mutating the parent",
  (mode) => {
    const parent = { AMBLE_HOME: "old-current", PASEO_HOME: "old-legacy", PATH: "fixture-path" };
    const child = daemonLaunchEnvironment({ env: parent, home: "selected-home", mode });
    expect(child.AMBLE_HOME).toBe("selected-home");
    expect(child.PASEO_HOME).toBe(child.AMBLE_HOME);
    expect(child.PATH).toBe(parent.PATH);
    expect(parent).toEqual({
      AMBLE_HOME: "old-current",
      PASEO_HOME: "old-legacy",
      PATH: "fixture-path",
    });
  },
);

test("a legacy-selected home reaches current children through AMBLE_HOME", () => {
  const parent = { PASEO_HOME: "legacy-selected-home" };
  const selected = resolveAmbleHomePath(parent);
  const child = daemonLaunchEnvironment({ env: parent, home: selected, mode: "managed" });
  expect(child.AMBLE_HOME).toBe(selected);
  expect(resolveAmbleHomePath(child)).toBe(selected);
  expect(child.PASEO_HOME).toBe(selected);
});

test("the configuration environment carries the Cloud computer marker the speech default reads", () => {
  expect(
    configurationEnvironment({ LYRE_CLOUD_COMPUTER_ID: "computer-1", SECRET: "x" })
      .LYRE_CLOUD_COMPUTER_ID,
  ).toBe("computer-1");
  expect(configurationEnvironment({ SECRET: "x" })).not.toHaveProperty("SECRET");
});
