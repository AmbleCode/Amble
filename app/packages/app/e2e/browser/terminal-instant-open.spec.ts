import { expect, test } from "../support/fixtures";
import { getOrInstallDaemonWebSocketGate } from "../support/helpers/daemon-websocket-gate";
import { clickNewTerminal, gotoWorkspace } from "../support/helpers/launcher";
import {
  expectTerminalBufferLine,
  TerminalE2EHarness,
  terminalInput,
  visibleTerminal,
} from "../support/helpers/terminal-dsl";

test.describe("Terminal instant open", () => {
  let harness: TerminalE2EHarness;

  test.beforeEach(async () => {
    harness = await TerminalE2EHarness.create({ tempPrefix: "terminal-instant-open-" });
  });

  test.afterEach(async () => {
    await harness.cleanup();
  });

  test("shows the terminal and takes typing before the host answers", async ({ page }) => {
    const gate = await getOrInstallDaemonWebSocketGate(page);
    await gotoWorkspace(page, harness.workspaceId);
    gate.holdNextClientRequest("create_terminal_request");

    await clickNewTerminal(page);
    await gate.waitForHeldClientRequest();
    await expect(visibleTerminal(page)).toHaveCount(1);
    await terminalInput(page).pressSequentially("echo typed-early");
    await terminalInput(page).press("Enter");
    gate.releaseHeldClientRequest();

    await expectTerminalBufferLine(page, "typed-early");
  });
});
