import { expect, test } from "vitest";
import { configurationEnvironment, daemonLaunchEnvironment } from "./config-environment.js";
import { resolveAmbleHomePath } from "./amble-home.js";

test.each(["managed", "deployment"] as const)(
  "%s launches emit the selected canonical home and no PASEO_HOME without mutating the parent",
  (mode) => {
    const parent = { AMBLE_HOME: "old-current", PATH: "fixture-path" };
    const child = daemonLaunchEnvironment({ env: parent, home: "selected-home", mode });
    expect(child.AMBLE_HOME).toBe("selected-home");
    expect(Object.keys(child).some((key) => key.startsWith("PASEO_"))).toBe(false);
    expect(child.PATH).toBe(parent.PATH);
    expect(parent).toEqual({ AMBLE_HOME: "old-current", PATH: "fixture-path" });
  },
);

test("a selected home reaches current children through AMBLE_HOME", () => {
  const parent = { AMBLE_HOME: "legacy-selected-home" };
  const selected = resolveAmbleHomePath(parent);
  const child = daemonLaunchEnvironment({ env: parent, home: selected, mode: "managed" });
  expect(child.AMBLE_HOME).toBe(selected);
  expect(resolveAmbleHomePath(child)).toBe(selected);
  expect(child.AMBLE_HOME).toBe(selected);
});

test("the configuration environment carries the Cloud computer marker the speech default reads", () => {
  expect(
    configurationEnvironment({ AMBLE_CLOUD_COMPUTER_ID: "computer-1", SECRET: "x" })
      .AMBLE_CLOUD_COMPUTER_ID,
  ).toBe("computer-1");
  expect(configurationEnvironment({ SECRET: "x" })).not.toHaveProperty("SECRET");
});
