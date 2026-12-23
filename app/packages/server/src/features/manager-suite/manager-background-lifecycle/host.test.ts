import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { createHostManagerLifecycle } from "./host.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) removeTempDirSync(home);
});

const instance = { hostId: "host", pid: 1234, startedAt: "2026-10-13T12:00:00.000Z" };
const request = {
  version: 1,
  requestId: "quit",
  purpose: "desktop_quit",
  expectedInstance: instance,
};

function lifecycle(lock: object | undefined) {
  const home = createTempDirSync("manager-lifecycle-", { cleanup: "manual" });
  homes.push(home);
  if (lock) writeFileSync(path.join(home, "paseo.pid"), JSON.stringify(lock));
  const shutdown = vi.fn();
  return {
    shutdown,
    owner: createHostManagerLifecycle({
      home,
      serverId: "host",
      hasApprovedWork: () => false,
      shutdown,
    }),
  };
}

it("stops an idle daemon identified by its own process lock", async () => {
  const { owner, shutdown } = lifecycle({
    pid: instance.pid,
    startedAt: instance.startedAt,
    hostname: "computer",
    uid: 0,
    listen: null,
  });
  expect(await owner.stopIfIdle(request)).toMatchObject({ kind: "shutdown_requested" });
  expect(shutdown).toHaveBeenCalledWith("quit", "desktop_quit");
});

it("refuses to stop without a process lock", async () => {
  const { owner, shutdown } = lifecycle(undefined);
  expect(await owner.stopIfIdle(request)).toMatchObject({
    kind: "refused",
    code: "MANAGER_UNAVAILABLE",
  });
  expect(shutdown).not.toHaveBeenCalled();
});
