import { describe, expect, it } from "vitest";
import {
  canOpenVideoOnRoute,
  isAudioFilePath,
  isHostLocalConnection,
  isImageFilePath,
  isVideoFilePath,
} from "./policy";

describe("local video preview policy", () => {
  it("recognizes the browser video formats Amble can present", () => {
    expect(isVideoFilePath("recordings/demo.MP4")).toBe(true);
    expect(isVideoFilePath("recordings/demo.webm")).toBe(true);
    expect(isVideoFilePath("recordings/demo.mp3")).toBe(false);
    expect(isVideoFilePath("recordings/mp4")).toBe(false);
  });

  it("recognizes audio recordings linked from chat", () => {
    expect(isAudioFilePath("recordings/memo.MP3")).toBe(true);
    expect(isAudioFilePath("recordings/memo.wav")).toBe(true);
    expect(isAudioFilePath("recordings/memo.m4a")).toBe(true);
    expect(isAudioFilePath("recordings/memo.mp4")).toBe(false);
    expect(isAudioFilePath("recordings/mp3")).toBe(false);
  });

  it("recognizes image outputs and ignores unrelated extensions", () => {
    expect(isImageFilePath("output/shot.PNG")).toBe(true);
    expect(isImageFilePath("output/shot.jpeg")).toBe(true);
    expect(isImageFilePath("output/shot.svg")).toBe(true);
    expect(isImageFilePath("output/notes.md")).toBe(false);
    expect(isImageFilePath("output/archive.png.zip")).toBe(false);
  });

  it("allows only the active direct TCP route", () => {
    expect(canOpenVideoOnRoute({ type: "directTcp", endpoint: "192.168.1.8:6767" })).toBe(true);
    expect(canOpenVideoOnRoute({ type: "relay", endpoint: "relay.example:443" })).toBe(false);
    expect(canOpenVideoOnRoute(undefined)).toBe(false);
    expect(canOpenVideoOnRoute(undefined, true)).toBe(true);
    expect(canOpenVideoOnRoute({ type: "relay", endpoint: "relay.example:443" }, true)).toBe(false);
  });

  it("treats loopback TCP and local IPC as host-local, and saved LAN addresses as remote", () => {
    expect(
      isHostLocalConnection({ id: "local", type: "directTcp", endpoint: "localhost:6767" }),
    ).toBe(true);
    expect(
      isHostLocalConnection({ id: "local", type: "directTcp", endpoint: "127.0.0.1:6767" }),
    ).toBe(true);
    expect(
      isHostLocalConnection({ id: "ipc", type: "directPipe", path: "\\\\.\\pipe\\amble" }),
    ).toBe(true);
    expect(isHostLocalConnection({ id: "ipc", type: "directSocket", path: "/tmp/amble.sock" })).toBe(
      true,
    );
    expect(
      isHostLocalConnection({ id: "lan", type: "directTcp", endpoint: "192.168.1.8:6767" }),
    ).toBe(false);
    expect(
      isHostLocalConnection({
        id: "relay",
        type: "relay",
        relayEndpoint: "relay.example:443",
        daemonPublicKeyB64: "key",
      }),
    ).toBe(false);
  });
});
