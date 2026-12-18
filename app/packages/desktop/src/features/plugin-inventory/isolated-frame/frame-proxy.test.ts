import { createServer, connect, type Server, type Socket } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFrameProxy, parseConnectTarget, type FrameProxy } from "./frame-proxy.js";

const credential = "secret";
const authorization = `Proxy-Authorization: Basic ${Buffer.from(`frame:${credential}`).toString("base64")}\r\n`;
const open: Array<{ close(): void }> = [];
function echoBack(socket: Socket): void {
  socket.on("error", () => {});
  socket.on("data", (data) => socket.write(data));
}
afterEach(() => open.splice(0).forEach((item) => item.close()));

async function started(
  input: {
    allow?: boolean;
    addresses?: string[];
    connect?: (port: number, address: string) => Socket;
  } = {},
) {
  const warn = vi.fn();
  const proxy: FrameProxy = createFrameProxy({
    allow: input.allow ?? true,
    credential,
    resolve: async () => input.addresses ?? ["93.184.216.34"],
    localSubnets: () => [],
    warn,
    ...(input.connect ? { connect: input.connect } : {}),
  });
  open.push(proxy);
  return { port: await proxy.listen(), warn };
}

/** Sends `request` to the proxy and returns what it answers up to the end of the connection. */
function ask(port: number, request: string, then?: (socket: Socket) => void): Promise<string> {
  return new Promise((resolve) => {
    const socket = connect(port, "127.0.0.1");
    let text = "";
    socket.on("data", (chunk) => {
      text += chunk.toString("latin1");
      then?.(socket);
    });
    socket.on("close", () => resolve(text));
    socket.on("error", () => socket.destroy());
    socket.write(request);
    setTimeout(() => socket.destroy(), 3000);
  });
}

describe("the frame proxy", () => {
  it("parses CONNECT targets", () => {
    expect(parseConnectTarget("example.com:443")).toEqual({ host: "example.com", port: 443 });
    expect(parseConnectTarget("[2606:4700::1111]:8443")).toEqual({
      host: "2606:4700::1111",
      port: 8443,
    });
    for (const bad of [
      "example.com",
      "example.com:0",
      "example.com:70000",
      "[example.com]:443",
      "a:b:443",
    ]) {
      expect(parseConnectTarget(bad), bad).toBeNull();
    }
  });

  it("asks for the credential first, and refuses a wrong one", async () => {
    const { port } = await started();
    const none = await ask(
      port,
      "CONNECT example.com:443 HTTP/1.1\r\nHost: example.com:443\r\n\r\n",
    );
    expect(none).toMatch(/^HTTP\/1\.1 407 /u);
    const wrong = await ask(
      port,
      `CONNECT example.com:443 HTTP/1.1\r\nProxy-Authorization: Basic ${Buffer.from("frame:no").toString("base64")}\r\n\r\n`,
    );
    expect(wrong).toMatch(/^HTTP\/1\.1 407 /u);
  });

  it("refuses everything when the frame has no network, and anything but CONNECT", async () => {
    const { port, warn } = await started({ allow: false });
    const closed = await ask(port, `CONNECT example.com:443 HTTP/1.1\r\n${authorization}\r\n`);
    expect(closed).toMatch(/^HTTP\/1\.1 403 /u);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("PLUGIN_FRAME_TUNNEL_BLOCKED"));
    const plain = await ask(port, `GET http://example.com/ HTTP/1.1\r\n${authorization}\r\n`);
    expect(plain).toMatch(/^HTTP\/1\.1 405 /u);
  });

  it("refuses this computer, its networks, local names, and names with any such address", async () => {
    const connected = vi.fn();
    for (const [target, addresses] of [
      ["127.0.0.1:443", []],
      ["[::1]:443", []],
      ["192.168.1.2:3478", []],
      ["localhost:443", ["93.184.216.34"]],
      ["printer.local:443", ["93.184.216.34"]],
      ["rebound.example:443", ["93.184.216.34", "127.0.0.1"]],
      ["nowhere.example:443", []],
    ] as const) {
      const { port } = await started({
        addresses: [...addresses],
        connect: (...args) => {
          connected(...args);
          throw new Error("must not connect");
        },
      });
      const answer = await ask(port, `CONNECT ${target} HTTP/1.1\r\n${authorization}\r\n`);
      expect(answer, target).toMatch(/^HTTP\/1\.1 403 /u);
    }
    expect(connected).not.toHaveBeenCalled();
  });

  it("tunnels to the address it checked, not the name", async () => {
    const echo: Server = createServer(echoBack);
    await new Promise<void>((done) => echo.listen(0, "127.0.0.1", done));
    open.push(echo);
    const echoPort = (echo.address() as { port: number }).port;
    const connectedTo: Array<[number, string]> = [];
    const { port } = await started({
      addresses: ["93.184.216.34"],
      // The test's stand-in for the public address: the tunnel goes to the one that was checked.
      connect: (target, address) => {
        connectedTo.push([target, address]);
        return connect(echoPort, "127.0.0.1");
      },
    });
    const answer = await ask(
      port,
      `CONNECT example.com:443 HTTP/1.1\r\n${authorization}\r\n`,
      (socket) => socket.write("ping"),
    );
    expect(answer).toMatch(/^HTTP\/1\.1 200 /u);
    expect(answer).toContain("ping");
    expect(connectedTo).toEqual([[443, "93.184.216.34"]]);
  });
});
