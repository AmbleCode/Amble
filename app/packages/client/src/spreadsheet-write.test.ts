import { expect, test } from "vitest";
import { DaemonClient } from "./daemon-client.js";

test("XLSX saves never reach an unknown/older host as a legacy text write", async () => {
  const client = new DaemonClient({
    url: "ws://daemon.test",
    clientId: "xlsx",
    reconnect: { enabled: false },
  });
  expect(
    await client.writeFile({
      cwd: "/project",
      path: "budget.xlsx",
      content: "UEs=",
      expectedModifiedAt: "now",
      expectedRevision: "v1",
      contentEncoding: "xlsx-base64",
    }),
  ).toEqual({ status: "error", error: "SPREADSHEET_HOST_UPDATE_REQUIRED" });
});
