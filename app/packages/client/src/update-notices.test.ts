import { describe, expect, test } from "vitest";
import { DaemonClient } from "./daemon-client";

// A client that has never connected knows nothing about the computer, like one that lost its
// connection. Neither is an old computer.
const disconnected = () =>
  new DaemonClient({
    url: "ws://test",
    clientId: "update-notices",
    reconnect: { enabled: false },
  });

describe("a disconnected client does not ask for an update", () => {
  const calls: [string, (client: DaemonClient) => Promise<unknown>][] = [
    ["a download", (client) => client.fileDownload({ action: "open" } as never)],
    ["read aloud", (client) => client.synthesizeSpeech({ text: "hello" } as never)],
    ["moving a chat to another provider", (client) => client.continueAgentOnProvider({} as never)],
    ["Slack setup", (client) => client.listSlackPromptApps()],
  ];

  test.each(calls)("%s reports a lost connection", async (_name, call) => {
    await expect(Promise.resolve().then(() => call(disconnected()))).rejects.toMatchObject({
      name: "DaemonConnectionError",
      code: "DAEMON_CONNECTION_LOST",
    });
  });
});
