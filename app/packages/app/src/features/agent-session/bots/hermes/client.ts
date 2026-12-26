/** The host calls the Owner's Bot panels make. */
export interface BotsHermesClient {
  botCurator: (
    request: import("@getpaseo/protocol/bot-curator").BotCuratorRequest,
  ) => Promise<import("@getpaseo/protocol/bot-curator").BotCuratorResult>;
  botProactivity: (
    request: import("@getpaseo/protocol/bot-proactivity").BotProactivityRequest,
  ) => Promise<import("@getpaseo/protocol/bot-proactivity").BotProactivitySettings>;
  botImport: (
    request: import("@getpaseo/protocol/bot-import").BotImportRequest,
  ) => Promise<import("@getpaseo/protocol/bot-import").BotImportResult>;
}
