import type {
  BotComputerRequest,
  BotComputerStatus,
  BotComputerTarget,
} from "@getpaseo/protocol/bot-computer";

/**
 * "Allow browser access" from the Computer pane. The first tab the computer still has is granted,
 * in the order given; the computer checks each one. With no tab to name, the computer opens its own
 * browser. A tab that is gone never turns into a different, empty browser.
 */
export async function allowBotBrowserAccess(input: {
  target: BotComputerTarget;
  browserIds: readonly (string | undefined)[];
  request(request: BotComputerRequest): Promise<BotComputerStatus>;
}): Promise<void> {
  const { target, request } = input;
  const status = await request({ ...target, action: "status" });
  const expectedRevision = status.grant?.revision ?? 0;
  const candidates = [...new Set(input.browserIds)].filter((id): id is string => !!id);
  if (!candidates.length) {
    await request({ ...target, action: "grant_host_browser", expectedRevision });
    return;
  }
  let gone: unknown;
  for (const browserId of candidates) {
    try {
      await request({ ...target, action: "grant", browserId, expectedRevision });
      return;
    } catch (error) {
      if (!(error instanceof Error && error.message === "BOT_COMPUTER_SOURCE_UNAVAILABLE"))
        throw error;
      gone = error;
    }
  }
  throw gone;
}
