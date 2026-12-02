import { describe, expect, it, vi } from "vitest";
import type {
  SongLiveBrowserRequest,
  SongLiveBrowserResult,
} from "@getpaseo/protocol/song-live-browser";
import { createLiveBrowserPorts } from "./live-browser-ports";

// ADR-0167: hand-back carries the generation of the state this view last showed.
const result = (generation?: number): SongLiveBrowserResult => ({
  state: {
    botId: "b",
    holder: "human",
    heldBy: "me",
    request: null,
    resumeSnapshotRequired: false,
    recoveryRequired: false,
    ...(generation === undefined ? {} : { generation }),
  },
  heldByYou: true,
  interactive: true,
  frame: null,
});

describe("live browser ports hand-back", () => {
  it("sends the last seen generation, updating as results arrive", async () => {
    const sent: SongLiveBrowserRequest[] = [];
    const generations = [3, 5];
    const request = vi.fn(async (req: SongLiveBrowserRequest) => {
      sent.push(req);
      return result(generations.shift());
    });
    const ports = createLiveBrowserPorts("b", request);
    await ports.state();
    await ports.state();
    await ports.release();
    expect(sent.at(-1)).toEqual({ action: "release", botId: "b", expectedGeneration: 5 });
  });

  it("sends none when the host reports no generation", async () => {
    const sent: SongLiveBrowserRequest[] = [];
    const ports = createLiveBrowserPorts("b", async (req) => {
      sent.push(req);
      return result();
    });
    await ports.state();
    await ports.release();
    expect(sent.at(-1)).toEqual({ action: "release", botId: "b" });
  });

  it("sends none before any state has been seen", async () => {
    const sent: SongLiveBrowserRequest[] = [];
    const ports = createLiveBrowserPorts("b", async (req) => {
      sent.push(req);
      return result(2);
    });
    await ports.release();
    expect(sent[0]).toEqual({ action: "release", botId: "b" });
  });
});
