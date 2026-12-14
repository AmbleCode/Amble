import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { EventTriggerViewWire } from "@getpaseo/protocol/event-triggers";
import type { ServiceConnectionSummary } from "@getpaseo/protocol/messages";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  connectorText,
  permissionTextKey,
  type AgentApps,
} from "@/features/connections/connectors";
import { describeEventTrigger } from "@/features/events-and-schedules/event-triggers";
import { useSessionStore } from "@/stores/session-store";
import { channelPlatformName } from "@/features/chat-agents/channel-agent";
import {
  channelStarters,
  connectedGrants,
  slackStarters,
  type ChatStarter,
  type Grant,
} from "./access-model";
import { useAccessOverview, type AccessStarters, type PeerStarter } from "./use-access-overview";

type Translate = ReturnType<typeof useTranslation>["t"];
const tx = (t: Translate, key: string, values?: Record<string, unknown>) =>
  t(`serviceConnections.overview.${key}`, values ?? {});

function grantText(t: Translate, grant: Grant): string {
  const lines: string[] = [];
  if (grant.account) lines.push(tx(t, grant.account));
  if (grant.tools?.kind === "attention") lines.push(tx(t, "toolsAttention"));
  if (grant.tools?.kind === "ready") {
    const actions = grant.tools.actions.map((kind) => connectorText(t, permissionTextKey(kind)));
    lines.push(
      actions.length
        ? `${tx(t, "tools", { actions: actions.join(", ") })} ${connectorText(t, "permissionsAsk")}`
        : tx(t, "toolsPlain"),
    );
  }
  return lines.join(" ");
}

function GrantRows({ grants, complete }: { grants: readonly Grant[]; complete: boolean }) {
  const { t } = useTranslation();
  return (
    <SettingsCard testID="access-overview-connected">
      {/* Nothing is only claimed once both lists were read. */}
      {grants.length === 0 && complete ? <SettingsRow label={tx(t, "noneConnected")} /> : null}
      {grants.map((grant) => (
        <SettingsRow key={grant.id} label={grant.name} hint={grantText(t, grant)} />
      ))}
      {complete ? null : <SettingsRow label={tx(t, "connectedUnread")} />}
    </SettingsCard>
  );
}

function StateBadge({ on }: { on: boolean }) {
  const { t } = useTranslation();
  return <StatusBadge label={tx(t, on ? "on" : "off")} variant={on ? "success" : "muted"} />;
}

function TriggerRow({
  trigger,
  serverId,
  limitsSenders,
}: {
  trigger: EventTriggerViewWire;
  serverId: string;
  limitsSenders: boolean;
}) {
  const { t } = useTranslation();
  const bot = useSessionStore(
    (state) => state.sessions[serverId]?.agents.get(trigger.agentId)?.title ?? null,
  );
  const summary = describeEventTrigger(t, trigger, limitsSenders);
  return (
    <SettingsRow
      label={tx(t, "triggerLabel", {
        name: trigger.name || summary.state,
        bot: bot || tx(t, "aBot"),
      })}
      hint={[summary.source, summary.who ?? tx(t, "tokenHolder"), summary.mode].join(" · ")}
      stackOnCompact
    >
      <StatusBadge label={summary.state} variant={summary.tone} />
    </SettingsRow>
  );
}

function ChatRow({ starter }: { starter: ChatStarter }) {
  const { t } = useTranslation();
  const { who, reach } = starter;
  let whoText = tx(t, "ownSlack");
  if (who.kind === "approved")
    whoText = tx(t, who.pairing ? "approvedOrPaired" : "approved", { count: who.count });
  let reachText: string;
  if (reach.kind === "slack") {
    reachText = [
      reach.chat ? tx(t, "toolFree") : null,
      reach.projects ? tx(t, "slackProjects", { count: reach.projects }) : null,
    ]
      .filter(Boolean)
      .join(" ");
  } else reachText = tx(t, reach.kind);
  return (
    <SettingsRow label={starter.platform} hint={`${whoText} ${reachText}`} stackOnCompact>
      <StateBadge on={starter.on} />
    </SettingsRow>
  );
}

function PeerRow({ peer, on }: { peer: PeerStarter; on: boolean }) {
  const { t } = useTranslation();
  return (
    <SettingsRow
      label={tx(t, "peerLabel", { name: peer.name })}
      hint={`${tx(t, "peerWho")} ${tx(t, peer.projectId ? "peerProject" : "toolFree")}`}
      stackOnCompact
    >
      <StateBadge on={on} />
    </SettingsRow>
  );
}

const SOURCE_NAMES = {
  triggers: "sourceTriggers",
  slack: "sourceSlack",
  chat: "sourceChat",
  a2a: "sourcePeers",
} as const;

function StarterRows({
  serverId,
  starters,
  limitsSenders,
}: {
  serverId: string;
  starters: AccessStarters;
  limitsSenders: boolean;
}) {
  const { t } = useTranslation();
  const chats = useMemo(
    () => [
      ...slackStarters(starters.slack ?? []),
      ...channelStarters(starters.chat ?? [], channelPlatformName),
    ],
    [starters.chat, starters.slack],
  );
  const triggers = starters.triggers ?? [];
  const peers = starters.a2a?.peers ?? [];
  const unread = (Object.keys(SOURCE_NAMES) as Array<keyof typeof SOURCE_NAMES>).filter(
    (source) => starters[source] === null,
  );
  const empty = triggers.length === 0 && chats.length === 0 && peers.length === 0;
  return (
    <SettingsCard testID="access-overview-starters">
      {triggers.map((trigger) => (
        <TriggerRow
          key={trigger.id}
          trigger={trigger}
          serverId={serverId}
          limitsSenders={limitsSenders}
        />
      ))}
      {chats.map((starter) => (
        <ChatRow key={starter.key} starter={starter} />
      ))}
      {peers.map((peer) => (
        <PeerRow key={peer.peerId} peer={peer} on={starters.a2a?.enabled === true} />
      ))}
      {/* Nothing is only claimed once every source was read. */}
      {empty && unread.length === 0 ? <SettingsRow label={tx(t, "noStarters")} /> : null}
      {unread.length > 0 ? (
        <SettingsRow
          label={tx(t, "unread", {
            sources: unread.map((source) => tx(t, SOURCE_NAMES[source])).join(", "),
          })}
        />
      ) : null}
      <SettingsRow label={tx(t, "howTo")} hint={tx(t, "access")} />
    </SettingsCard>
  );
}

/** One place for what is connected, what can start an agent, and what each may do. */
export function AccessOverview({
  serverId,
  connections,
  agentApps,
}: {
  serverId: string;
  /** Null while account connections have not been read. */
  connections: readonly ServiceConnectionSummary[] | null;
  agentApps: AgentApps;
}) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const { starters, limitsSenders, online, refresh } = useAccessOverview(serverId);
  const grants = useMemo(
    () => connectedGrants(connections ?? [], agentApps.rows),
    [connections, agentApps.rows],
  );
  const complete = connections !== null && agentApps.notice === null;
  // An offline computer reports nothing; the page already says it is offline.
  if (!online) return null;
  return (
    <>
      <SettingsSection title={tx(t, "connected")} testID="access-overview">
        <GrantRows grants={grants} complete={complete} />
      </SettingsSection>
      <SettingsSection title={tx(t, "starters")}>
        {starters ? (
          <StarterRows serverId={serverId} starters={starters} limitsSenders={limitsSenders} />
        ) : (
          <SettingsCard testID="access-overview-loading">
            <SettingsRow label={tx(t, "loading")} />
          </SettingsCard>
        )}
        <Button variant="ghost" size={isCompact ? "md" : "sm"} onPress={refresh}>
          {tx(t, "refresh")}
        </Button>
      </SettingsSection>
    </>
  );
}
