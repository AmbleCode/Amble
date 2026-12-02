// Routing on the existing encrypted LAN, relay and overlay door.
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import { RemoteOwnerAdmission } from "../../remote-routes/remote-access/index.js";

let home: string;
let admission: RemoteOwnerAdmission;

beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), "share-admission-"));
  admission = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
});
afterEach(() => {
  admission.close();
  closeTestSnapshots();
  rmSync(home, { recursive: true, force: true });
});

function connect(options?: { allowEnrollment?: boolean }) {
  const socket = Object.assign(new EventEmitter(), {
    send: vi.fn(async (_data: string) => {}),
    close: vi.fn(),
  });
  const accept = vi.fn(async () => {});
  const preview = vi.fn();
  admission.attach(socket, accept, preview, undefined, undefined, options);
  return { socket, accept, preview };
}

const begin = JSON.stringify({
  type: "amble.workspace-share.hello",
  v: 1,
  shareId: "share",
  secret: "s".repeat(43),
});

describe("collaborator routing", () => {
  it("hands a collaborator to the share door and never to Owner or preview admission", async () => {
    const door = { attach: vi.fn() };
    admission.setWorkspaceShareDoor(door);
    const { socket, accept, preview } = connect();
    socket.emit("message", begin);
    await vi.waitFor(() => expect(door.attach).toHaveBeenCalledWith(socket, begin));
    expect(accept).not.toHaveBeenCalled();
    expect(preview).not.toHaveBeenCalled();
    // The door now owns the socket: an Owner request on it is not admitted.
    socket.emit("message", JSON.stringify({ type: "lyre.owner.admit", credential: "x" }));
    await new Promise((resolve) => setImmediate(resolve));
    expect(accept).not.toHaveBeenCalled();
    expect(socket.send).not.toHaveBeenCalled();
  });

  it.each([
    ["there is no share door", false, undefined],
    ["it arrives on the overlay route", true, { allowEnrollment: false }],
  ])("refuses a collaborator when %s", async (_name, installed, options) => {
    const door = { attach: vi.fn() };
    if (installed) admission.setWorkspaceShareDoor(door);
    const { socket, accept, preview } = connect(options);
    socket.emit("message", begin);
    await vi.waitFor(() =>
      expect(socket.close).toHaveBeenCalledWith(4003, "OWNER_ADMISSION_DENIED"),
    );
    expect(door.attach).not.toHaveBeenCalled();
    expect(accept).not.toHaveBeenCalled();
    expect(preview).not.toHaveBeenCalled();
  });

  it("gives a collaborator's credential no Owner access", async () => {
    admission.setWorkspaceShareDoor({ attach: vi.fn() });
    const { socket, accept } = connect();
    socket.emit(
      "message",
      JSON.stringify({ type: "lyre.owner.admit", credential: "w".repeat(43) }),
    );
    await vi.waitFor(() => expect(socket.close).toHaveBeenCalled());
    expect(accept).not.toHaveBeenCalled();
  });
});
