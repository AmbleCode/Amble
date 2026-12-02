import { afterEach, expect, test } from "vitest";
import { scriptRunRecovery } from "./script-run-recovery";

afterEach(() => scriptRunRecovery.clear());

test("only the current run can settle a shared scope, and pending work cannot be acknowledged", () => {
  const token = scriptRunRecovery.start("host/project", "build")!;
  expect(scriptRunRecovery.start("host/project", "publish")).toBeNull();
  expect(scriptRunRecovery.acknowledge("host/project")).toBe(false);
  expect(scriptRunRecovery.start("other/project", "build")).not.toBeNull();
  scriptRunRecovery.finish("host/project", {}, false);
  expect(scriptRunRecovery.get("host/project")?.pending).toBe(true);
  scriptRunRecovery.finish("host/project", token, true);
  expect(scriptRunRecovery.get("host/project")?.pending).toBe(false);
  expect(scriptRunRecovery.start("host/project", "publish")).toBeNull();
  expect(scriptRunRecovery.acknowledge("host/project")).toBe(true);
  const next = scriptRunRecovery.start("host/project", "publish");
  scriptRunRecovery.finish("host/project", token, false);
  expect(scriptRunRecovery.get("host/project")?.token).toBe(next);
});
