# Amble Routing (renderer)

Settings > AI & agents > Routing. Amble Routing is the core view; other routing tabs arrive as
plugin contributions. The server contract is `@getpaseo/protocol/amble-routing` and
`packages/server/src/features/routing/amble-routing/README.md`.

- `RoutingSection` is the tab host. It shows a tab strip only when something besides Amble Routing
  contributes a tab. `usePluginRoutingTabs` maps installed plugins' settings screens that set
  `placement: { page: "ai.routing" }` (`packages/plugin/src/client/contracts.ts`) to tabs.
- `AmbleRoutingView` gates once on `server_info.features.ambleRouting` and wires the host;
  `AmbleRoutingPanel` renders a `RoutingController` and has no host dependency, which is what the
  browser test mounts.
- `routing-controller.ts` owns edits: apply locally, one save in flight, burst edits coalesce,
  a failed save restores the last host-confirmed list. `host-client.ts` is the only place the
  daemon RPC is mapped; it calls `DaemonClient.getAmbleRoutingList / saveAmbleRoutingList /
getAmbleRoutingUsage`.
- Policy (manual-only entries, credential class) is rendered from the host's `connections[]`;
  nothing here re-decides it. The only client rule is the confirmation before saving a second key
  of one service, which sets `separateAccount`, and the history-transfer consent, which is written
  to `allowedServices` once the host reports the new entry's service id.
- All legal and disclosure wording is in `i18n/resources/amble-routing-disclosure.ts`. Every locale
  uses that English text until counsel signs off. The page notice is always visible.
- Reordering: drag handle on web desktop, Move up / Move down everywhere.

The provider picker keeps unavailable Amble Routing visible with the host's reason
and a Routing settings action scoped to that host. It offers no model until the
host reports readiness. Usage's optional `activeEntryId` marks the next runnable
entry; an older host omitting it leaves entries Ready. Host `warnings` appear on
their named rows, or beside the list when they name no entry. These fields never
change provider selection or permission decisions.

## Starting mode per entry

Each row whose provider reports permission modes shows a **Starts in** picker (Provider default,
Ask first, Bypass and so on). It saves `defaultModeId` on that entry through the normal list save.
It applies only when a new chat starts on that entry; existing chats and mid-chat switches keep
their mode. The host ignores a saved mode its provider no longer offers (see the server README).

## Routing modes

The picker lists one Amble Routing row per mode. Selecting a row starts the chat
with that mode and stores it in host routing state; later requests keep it.

| Mode        | Starting entry                                                     |
| ----------- | ------------------------------------------------------------------ |
| Priority    | The list order, returning to the top when a limit resets.          |
| Round Robin | The available entry Amble started a routed chat on least recently. |
| Random      | A random available entry.                                          |
| Least used  | The available entry with the fewest routed starts.                 |
| Fill first  | Always the first available entry, ignoring return-to-top.          |
| Auto        | The available entry with the most provider-reported capacity left. |

Every mode continues down the ordered list after a failure. Weighted and
cost-optimized are not offered because entries carry no weight or price data.

Amble Routing is part of the base Routing page; it has no device-local opt-in. Every
picker and provider list shows the `amble-routing` entry when the host advertises it,
and the AI & agents Routing tab is always available.

## Composer controls

The model picker shows the Amble mark and the serving model; thinking, permission mode and
provider options are the serving connection's own. A running chat reads them from the chat
(`RoutedChatServingContext`, `composer/agent-controls`). A new chat reads them from the next entry
(`composer/draft/use-routed-draft-settings.ts`), and a host with
`server_info.features.ambleRoutingChatSettings` applies each choice its starting connection still
supports. Changing them keeps the chat routed.
