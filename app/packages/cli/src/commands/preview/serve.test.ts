import { EventEmitter } from "node:events";
import { Command } from "commander";
import { expect, test, vi } from "vitest";
import { startStaticPreview } from "@getpaseo/server/app-preview";
import { runServe } from "./serve.js";

vi.mock("@getpaseo/server/app-preview", () => ({ startStaticPreview: vi.fn() }));

test("rejects remote and invalid-port requests before opening a listener", async () => {
  vi.mocked(startStaticPreview).mockClear();
  const command = new Command().option("--host <host>");
  command.setOptionValue("host", "remote");
  await expect(runServe(".", { port: "5173" }, command)).rejects.toThrow("local-only");
  command.setOptionValue("host", undefined);
  await expect(runServe(".", { port: "0" }, command)).rejects.toThrow("PREVIEW_CONFIG_INVALID");
  expect(startStaticPreview).not.toHaveBeenCalled();
});

test("waits for service disposal and removes its signal handlers", async () => {
  const server = new EventEmitter();
  const listeners = process.listenerCount("SIGTERM");
  vi.mocked(startStaticPreview).mockResolvedValue(
    server as Awaited<ReturnType<typeof startStaticPreview>>,
  );
  const running = runServe("dist", { port: "5173" }, new Command());
  await vi.waitFor(() => expect(process.listenerCount("SIGTERM")).toBe(listeners + 1));
  server.emit("close");
  await running;
  expect(process.listenerCount("SIGTERM")).toBe(listeners);
});

test("does not expose filesystem paths in a failed static launch", async () => {
  vi.mocked(startStaticPreview).mockRejectedValue(new Error("C:/private/secret"));
  await expect(runServe("dist", { port: "5173" }, new Command())).rejects.toThrow(
    "PREVIEW_START_FAILED: Check the static directory and whether its port is in use.",
  );
});
