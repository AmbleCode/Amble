import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import type { BotLearningProposal } from "@getpaseo/protocol/bot-knowledge";
import { Button } from "@/components/ui/button";
import {
  BotsComputerActionCard,
  createLiveBrowserPorts,
  isBotsBrowserHelpTool,
  isBotsComputerTool,
  type BotsComputerCardStatus,
} from "../computer/timeline";
import { useDotsAccess } from "../access";
import { useBotsBrowserPanel } from "../browser-panel";
import { dotsRepository } from "../device-store";
import { requestBotsPages } from "../host-pages";
import { requestBotsLiveBrowser } from "../host-capabilities";
import {
  ConnectionActionCard,
  deriveOwnerApprovalIntent,
  OwnerApprovalCard,
  parseHeldConnectionAction,
  parseOwnerApprovalRequest,
} from "../owner-approvals";
import { CheckInOfferCard, parseCheckInOffer } from "../check-ins";
import { GenerativeResultCard, parseGenerativeCard } from "../generative-results";
import { useHostFeature } from "@/runtime/host-features";
import type { Dot, DotChat, DotsData } from "../model";
import { BotsChatPageLinkNote, useBotsChatPageLink } from "../page-chat-link-hook";
import { styles } from "../styles";
import { BotsStyleScope } from "../style-scope";
import {
  isBotsCheckInOfferTool,
  isBotsLearningProposalTool,
  isBotsPageTimelineTool,
  botsLearningProposal,
  botsSavedPageResult,
  botsTimelineChat,
  botsTimelineComputerRoute,
  type BotsTimelineContext,
} from "./model";
import { botsHandoffCard, isBotsHandoffTool } from "./handoff";
import { BotsHandoffCard } from "./handoff-card";
import { BotsInstructionsCard } from "./instructions-card";
import { botsInstructionsSuggestion, isBotsInstructionsTool } from "./instructions";
import { openBotsTimelinePage } from "./open-page";
import { botsSetupSuggestion, isBotsSetupTool } from "./setup-change";
import { BotsSetupCard } from "./setup-change-card";
import { BotsProposalCard } from "./proposal-card";

interface Props {
  serverId: string | null | undefined;
  agentId: string;
  workspaceId: string | null | undefined;
  active: boolean;
  readOnly: boolean;
  toolName: string;
  status: BotsComputerCardStatus;
  detail?: ToolCallDetail;
  children: ReactNode;
}
function pushBotsRoute(route: string) {
  const url = new URL(route, "https://bot.invalid");
  if (url.pathname !== "/dots") throw Error("DOTS_LINK_UNAVAILABLE");
  router.push({ pathname: "/dots", params: Object.fromEntries(url.searchParams) });
}
/**
 * A tool call that left a change waiting for the owner (ADR-0108) gets an approval card under it,
 * like a schedule the agent created. The card is owner-only chrome: never in a read-only or
 * hidden transcript.
 */
export function BotsTimelineToolRow(props: Props) {
  // A transcript in a workspace chat is outside the Bots route: give the card the same Bots
  // styling context it has inside the Bots workspace.
  return (
    <BotsStyleScope serverId={props.serverId}>
      <BotsTimelineToolRowContent {...props} />
    </BotsStyleScope>
  );
}
function BotsTimelineToolRowContent(props: Props) {
  const card = parseGenerativeCard(props.toolName, props.status, props.detail);
  // A card the Bot drew (ADR-0347) sits under its ordinary tool row, in any transcript.
  if (card)
    return (
      <>
        {props.children}
        <GenerativeResultCard
          result={card}
          serverId={props.serverId}
          agentId={props.agentId}
          active={props.active}
          readOnly={props.readOnly}
          detail={props.detail}
        />
      </>
    );
  // Keyed by the tool and its input, like a schedule card; the result only pins down which request it was.
  const request =
    props.readOnly || !props.serverId
      ? null
      : parseOwnerApprovalRequest(props.status, props.detail);
  const intent =
    props.readOnly || !props.serverId
      ? null
      : deriveOwnerApprovalIntent(props.toolName, props.status, props.detail);
  // A connection action the host is holding for the Owner (ADR-0160): same chrome, same rules.
  const held =
    props.readOnly || !props.serverId
      ? null
      : parseHeldConnectionAction(props.toolName, props.status, props.detail);
  if ((!request && !intent && !held) || !props.serverId) return <BotsTimelineGatedRow {...props} />;
  return (
    <>
      <BotsTimelineGatedRow {...props} />
      {request || intent ? (
        <OwnerApprovalCard
          serverId={props.serverId}
          agentId={props.agentId}
          request={request}
          intent={intent}
          active={props.active}
        />
      ) : null}
      {held ? (
        <ConnectionActionCard
          serverId={props.serverId}
          agentId={props.agentId}
          held={held}
          active={props.active}
        />
      ) : null}
    </>
  );
}
/** Calls whose result may draw a Bot card; ordinary rows never load Bot data. */
const botsTimelineCardTools: ReadonlyArray<(name: string) => boolean> = [
  isBotsComputerTool,
  isBotsBrowserHelpTool,
  isBotsPageTimelineTool,
  isBotsCheckInOfferTool,
  isBotsLearningProposalTool,
  isBotsHandoffTool,
  isBotsInstructionsTool,
  isBotsSetupTool,
];
function botsTimelineCardTool(name: string): boolean {
  return botsTimelineCardTools.some((matches) => matches(name));
}
type CallProps = Pick<Props, "toolName" | "status" | "detail" | "agentId">;
/** The check-in this call offered, with the Bot it belongs to. */
function offerUnderCall(
  props: CallProps,
  chat: DotChat,
  dots: readonly Dot[],
): { offer: NonNullable<ReturnType<typeof parseCheckInOffer>>; dot: Dot } | null {
  const offer = parseCheckInOffer(props.toolName, props.status, props.detail);
  if (!offer) return null;
  const dot = dots.find((entry) => entry.id === chat.dotId);
  return dot ? { offer, dot } : null;
}
function proposalUnderCall(
  props: CallProps,
  chat: DotChat,
  dots: readonly Dot[],
): { proposal: BotLearningProposal; chat: DotChat; dot: Dot } | null {
  const proposal = botsLearningProposal(props.toolName, props.status, props.detail);
  if (
    !proposal ||
    proposal.origin.dotId !== chat.dotId ||
    proposal.origin.agentId !== props.agentId
  )
    return null;
  const dot = dots.find((entry) => entry.id === chat.dotId);
  return dot ? { proposal, chat, dot } : null;
}
/** The cards read from a call alone: a hand-off, and what the Bot suggests. */
function BotsCallCards({
  call,
  data,
  serverId,
  dotId,
}: {
  call: CallProps;
  data: DotsData;
  serverId: string;
  dotId: string;
}) {
  const handoff = botsHandoffCard(call, data, serverId);
  const suggestion = botsInstructionsSuggestion(call);
  const setup = botsSetupSuggestion(call);
  return (
    <>
      {handoff && <BotsHandoffCard card={handoff} open={pushBotsRoute} />}
      {suggestion && <BotsInstructionsCard dotId={dotId} suggestion={suggestion} />}
      {setup && <BotsSetupCard serverId={serverId} agentId={call.agentId} suggestion={setup} />}
    </>
  );
}
/** Ordinary rows never load Bot. Canonical details and MCP presentation retain their owners. */
function BotsTimelineGatedRow(props: Props) {
  if (
    props.readOnly ||
    !props.active ||
    !props.serverId ||
    !props.workspaceId ||
    !botsTimelineCardTool(props.toolName)
  )
    return props.children;
  return <BotsTimelineAuthorizedRow {...props} />;
}
function BotsTimelineAuthorizedRow(props: Props) {
  const access = useDotsAccess();
  if (access !== "allowed") return props.children;
  return <BotsTimelineResultRow {...props} />;
}
function BotsTimelineResultRow({ children, ...props }: Props) {
  const { t } = useTranslation();
  const snapshot = useSyncExternalStore(
    dotsRepository.subscribe,
    dotsRepository.getSnapshot,
    dotsRepository.getSnapshot,
  );
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const context = useMemo<BotsTimelineContext>(
    () => ({ serverId: props.serverId!, agentId: props.agentId, workspaceId: props.workspaceId! }),
    [props.serverId, props.agentId, props.workspaceId],
  );
  const identity = JSON.stringify([context, props.active, props.readOnly]);
  const current = useRef({ identity, active: true });
  current.current = { identity, active: true };
  useEffect(() => {
    void dotsRepository.load();
    return () => {
      current.current.active = false;
    };
  }, []);
  const computerRoute = snapshot.ready ? botsTimelineComputerRoute(snapshot.data, context) : null;
  const page = botsSavedPageResult(props.toolName, props.detail);
  // COMPAT(botLiveBrowser): an older host without the flag keeps the static card.
  const hostId = props.serverId!;
  // Reactive: the flag can appear or disappear when the host reconnects.
  const liveSupported = useHostFeature(hostId, "botLiveBrowser");
  // COMPAT(botLiveBrowserHelpCancel): older hosts cannot end a waiting request without take-over.
  const helpCancelSupported = useHostFeature(hostId, "botLiveBrowserHelpCancel");
  const browserPanel = useBotsBrowserPanel();
  const pageLink = useBotsChatPageLink(snapshot, hostId, props.agentId, page);
  const live = useMemo(
    () =>
      liveSupported
        ? createLiveBrowserPorts(
            props.agentId,
            (request) => requestBotsLiveBrowser(hostId, request),
            false,
            helpCancelSupported,
          )
        : undefined,
    [liveSupported, helpCancelSupported, hostId, props.agentId],
  );
  const openBrowser = useCallback(() => {
    if (!current.current.active || current.current.identity !== identity) return;
    browserPanel?.show();
  }, [identity, browserPanel]);
  const openComputer = useCallback(() => {
    if (!current.current.active || current.current.identity !== identity) return;
    const route = botsTimelineComputerRoute(dotsRepository.getSnapshot().data, context);
    if (route) pushBotsRoute(route);
  }, [identity, context]);
  const openPage = useCallback(async () => {
    if (!page || busy || !current.current.active) return;
    setBusy(true);
    setFeedback("");
    try {
      await openBotsTimelinePage(context, page, {
        data: () => dotsRepository.getSnapshot().data,
        current: () => current.current.active && current.current.identity === identity,
        readPage: (serverId, spaceId, pageId) =>
          requestBotsPages(serverId, { action: "read_page", spaceId, pageId }),
        change: dotsRepository.change,
        save: async () => {
          await dotsRepository.flush();
          if (dotsRepository.getSnapshot().status !== "saved") throw Error("DOTS_SAVE_REQUIRED");
        },
        navigate: pushBotsRoute,
      });
    } catch {
      if (current.current.active && current.current.identity === identity)
        setFeedback(
          t(
            "This page could not be opened. Device drafts were retained. Open Bots to review its Space and connection.",
          ),
        );
    } finally {
      if (current.current.active && current.current.identity === identity) setBusy(false);
    }
  }, [page, busy, context, identity, t]);
  const openPagePressed = useCallback(() => {
    void openPage();
  }, [openPage]);
  // A credential change is the Owner's. The card only tells the Bot the Owner's answer.
  const answerCredentialHandoff = useCallback(
    async (answer: "did" | "decline") => {
      if (!current.current.active || current.current.identity !== identity)
        throw new Error("BOT_UNAVAILABLE");
      const { getHostRuntimeStore } = await import("@/runtime/host-runtime");
      const client = getHostRuntimeStore().getClient(hostId);
      if (!client) throw new Error("BOT_CAPABILITY_UNAVAILABLE");
      await client.sendAgentMessage(
        props.agentId,
        answer === "did"
          ? "I did it myself. Continue without changing the credential."
          : "Don't do it. Do not change the credential; stop this task.",
        { messageId: crypto.randomUUID(), images: [], attachments: [] },
      );
    },
    [hostId, identity, props.agentId],
  );
  const timelineChat = snapshot.ready ? botsTimelineChat(snapshot.data, context) : null;
  if (!snapshot.ready || !timelineChat) return children;
  const offer = offerUnderCall(props, timelineChat, snapshot.data.dots);
  const proposed = proposalUnderCall(props, timelineChat, snapshot.data.dots);
  return (
    <>
      {children}
      <BotsCallCards
        call={props}
        data={snapshot.data}
        serverId={hostId}
        dotId={timelineChat.dotId}
      />
      {offer && (
        <CheckInOfferCard
          serverId={props.serverId!}
          agentId={props.agentId}
          chat={timelineChat}
          dot={offer.dot}
          offer={offer.offer}
          active={props.active}
        />
      )}
      {proposed && (
        <BotsProposalCard
          serverId={props.serverId!}
          agentId={props.agentId}
          chat={proposed.chat}
          dot={proposed.dot}
          proposal={proposed.proposal}
          active={props.active}
        />
      )}
      {(isBotsComputerTool(props.toolName) || isBotsBrowserHelpTool(props.toolName)) && (
        <BotsComputerActionCard
          toolName={props.toolName}
          status={props.status}
          detail={props.detail}
          onOpenComputer={computerRoute ? openComputer : undefined}
          onOpenBrowser={browserPanel ? openBrowser : undefined}
          onHandoffAnswer={answerCredentialHandoff}
          live={live}
        />
      )}
      {page && props.status === "completed" && (
        <View style={styles.section} testID="bot-saved-page-card">
          <Text style={styles.text}>
            {page.title || t(page.deleted ? "Page deleted" : "Saved page")} · {t("Revision")}{" "}
            {page.revision}
          </Text>
          {!page.deleted && (
            <Button
              variant="outline"
              disabled={busy || pageLink?.kind === "disabled"}
              onPress={openPagePressed}
            >
              {t("Open saved page")}
            </Button>
          )}
          <BotsChatPageLinkNote link={pageLink} />
          {!!feedback && (
            <Text style={styles.error} accessibilityRole="alert">
              {feedback}
            </Text>
          )}
        </View>
      )}
    </>
  );
}
