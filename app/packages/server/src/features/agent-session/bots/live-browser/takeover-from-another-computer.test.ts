import { describe, expect, it } from "vitest";
import type {
  BrowserAutomationCommand,
  BrowserAutomationCommandName,
} from "@getpaseo/protocol/browser-automation/rpc-schemas";
import { BrowserToolsBroker } from "../../../../server/browser-tools/broker.js";
import { BotsComputerService } from "../computer-actions/service.js";
import type { BotsComputerState } from "../computer-actions/contracts.js";
import { createElectronTabChannel } from "./electron-channel.js";

// The Bot runs on one computer and its tab is in that computer's desktop app. A second desktop app
// is connected from another computer, which is where the person takes over from.
const botTab = "11111111-1111-4111-8111-111111111111";
const closedTab = "22222222-2222-4222-8222-222222222222";
const laptopTab = "33333333-3333-4333-8333-333333333333";
const target = { serverId: "main-pc", agentId: "agent", dotId: "dot", workspaceId: "workspace" };

const COMMANDS: BrowserAutomationCommandName[] = ["list_tabs", "live_frame", "live_input"];

function connect(broker: BrowserToolsBroker, id: string, browserId: string, workspaceId: string) {
  const received: BrowserAutomationCommand[] = [];
  broker.registerClient({
    id,
    hostKind: "desktop app",
    supportedCommands: COMMANDS,
    sendBrowserAutomationRequest: (request) => {
      const { command, requestId } = request;
      received.push(command);
      const respond = (result: object) =>
        broker.receiveResponse({
          type: "browser.automation.execute.response",
          payload: { requestId, ok: true, result: result as never },
        });
      if (command.command === "list_tabs")
        respond({
          command: "list_tabs",
          tabs: [
            {
              browserId,
              workspaceId,
              url: "https://example.com/",
              title: "Example",
              isActive: true,
              isLoading: false,
            },
          ],
        });
      else if (command.command === "live_frame")
        respond({
          command: "live_frame",
          browserId,
          paused: null,
          dataBase64: "AAAA",
          mimeType: "image/jpeg",
          width: 800,
          height: 600,
          viewportWidth: 800,
          viewportHeight: 600,
        });
      else if (command.command === "live_input") respond({ command: "live_input", browserId });
    },
  });
  return received;
}

function computers() {
  const broker = new BrowserToolsBroker({ defaultTimeoutMs: 500 });
  const mainPc = connect(broker, "main-pc-app", botTab, "workspace");
  const laptop = connect(broker, "laptop-app", laptopTab, "another-workspace");
  return { broker, mainPc, laptop };
}

function computerService(broker: BrowserToolsBroker) {
  let state: BotsComputerState | null = null;
  const service = new BotsComputerService({
    serverId: "main-pc",
    broker,
    browserEnabled: () => true,
    scope: async () => ({
      dotId: "dot",
      bindingRevision: 1,
      workspaceId: "workspace",
      cwd: "/bot",
    }),
    persistence: {
      load: async () => structuredClone(state),
      save: async (_owner, value) => {
        state = structuredClone(value);
      },
    },
    beginOperation: async () => {
      throw new Error("no Bot action runs here");
    },
  });
  const grant = (browserId: string, allowed = true) =>
    service.request(
      { ownerId: "owner", actor: "owner", authorize: async () => allowed },
      { ...target, action: "grant", browserId, expectedRevision: 0 },
    );
  const current = async () => {
    const saved = state?.grants[0];
    return saved
      ? { browserId: saved.browserId, workspaceId: saved.workspaceId, active: saved.enabled }
      : null;
  };
  return { grant, current };
}

describe("taking over a Bot's browser from another computer", () => {
  it("grants only a tab the computer still has, in the Bot's workspace, for an owner", async () => {
    const { broker } = computers();
    const { grant, current } = computerService(broker);
    await expect(grant(closedTab)).rejects.toThrow("BOT_COMPUTER_SOURCE_UNAVAILABLE");
    await expect(grant(laptopTab)).rejects.toThrow("BOT_COMPUTER_SOURCE_UNAVAILABLE");
    await expect(grant(botTab, false)).rejects.toThrow("BOT_COMPUTER_DENIED");
    expect(await current()).toBeNull();
    await grant(botTab);
    expect(await current()).toEqual({ browserId: botTab, workspaceId: "workspace", active: true });
  });

  it("sends frames and input to the computer that has the tab", async () => {
    const { broker, mainPc, laptop } = computers();
    const { grant, current } = computerService(broker);
    await grant(botTab);
    const channel = createElectronTabChannel({ broker, grant: current });
    await expect(channel.screenshot("agent")).resolves.toMatchObject({ dataBase64: "AAAA" });
    const stream = await channel.openStream("agent", { onFrame: () => undefined, onClose() {} });
    stream.input({ type: "text", text: "hello" });
    const sent = () => mainPc.map((command) => command.command);
    await expect.poll(sent, { timeout: 10_000 }).toContain("live_input");
    stream.close();
    expect(laptop.every((command) => command.command === "list_tabs")).toBe(true);
  });

  it("finds the tab again after the Bot's computer restarts", async () => {
    const first = computers();
    const { grant, current } = computerService(first.broker);
    await grant(botTab);
    // A new broker has seen no tab list, so it cannot tell which of the two apps has the tab.
    const { broker, mainPc } = computers();
    const channel = createElectronTabChannel({ broker, grant: current });
    await expect(channel.screenshot("agent")).resolves.toMatchObject({ dataBase64: "AAAA" });
    expect(mainPc.map((command) => command.command)).toEqual(["list_tabs", "live_frame"]);
  });
});
