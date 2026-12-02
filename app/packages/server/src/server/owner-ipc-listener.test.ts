import http from "node:http";
import { expect, test } from "vitest";
import { desktopDaemonListen } from "./desktop-daemon-listen.js";
import { createTestPaseoDaemon } from "./test-utils/paseo-daemon.js";

function pipeGet(socketPath: string, path: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const request = http.request({ socketPath, path, method: "GET" }, (response) => {
      let data = "";
      response.on("data", (chunk) => {
        data += chunk;
      });
      response.on("end", () => resolve({ status: response.statusCode ?? 0, body: data }));
    });
    request.on("error", reject);
    request.end();
  });
}

test("desktop-managed TCP daemon exposes owner pairing routes on its home pipe", async () => {
  const daemon = await createTestPaseoDaemon({ desktopManaged: true });
  try {
    // The primary TCP listen is preserved for the WebSocket API, agent MCP and CLI.
    expect(daemon.daemon.getListenTarget()?.type).toBe("tcp");
    const pipe = desktopDaemonListen(daemon.paseoHome);
    const overPipe = await pipeGet(pipe, "/api/remote-access/");
    expect(overPipe.status).toBe(200);
    expect(JSON.parse(overPipe.body).serverId).toBeTruthy();
    // Loopback TCP is still not owner authority.
    const overTcp = await fetch(`http://127.0.0.1:${daemon.port}/api/remote-access/`);
    expect(overTcp.status).toBe(403);
    expect(await overTcp.json()).toEqual({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
  } finally {
    await daemon.close();
  }
});

test("unmanaged TCP daemon exposes no owner pipe", async () => {
  const daemon = await createTestPaseoDaemon({});
  try {
    const pipe = desktopDaemonListen(daemon.paseoHome);
    await expect(pipeGet(pipe, "/api/remote-access/")).rejects.toThrow();
  } finally {
    await daemon.close();
  }
});
