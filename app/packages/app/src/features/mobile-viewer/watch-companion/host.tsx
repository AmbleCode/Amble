import { useEffect, useRef, useState } from "react";
import { dismissChatNotifications } from "@/features/navigation/notifications/delivered";
import { AppState, Platform } from "react-native";
import * as Crypto from "expo-crypto";
import Constants from "expo-constants";
import { UnistylesRuntime } from "react-native-unistyles";
import type { BotOwnerApprovalsRequest } from "@getpaseo/protocol/bot-owner-approvals";
import type { CrossHostAgentPermissionResponse } from "@getpaseo/protocol/cross-host-agent-bridge";
import {
  matchesCrossHostPermissionResolution,
  prepareCrossHostPermissionResponse,
} from "@/features/cross-host/cross-host-orchestration";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { selectAgentTurnPresentation, useSessionStore } from "@/stores/session-store";
import { dispatchComposerAgentMessage } from "@/composer/actions";
import { createMessageSubmissionWriter } from "@/composer/submission/writer";
import {
  createBackgroundAgeProbe,
  useAgeAssuranceAccess,
  useAgeAssuranceBlocked,
} from "@/features/account-billing/age-assurance";
import { DictationStreamSender } from "@/dictation/dictation-stream-sender";
import { PCM_DICTATION_FORMAT } from "@/hooks/use-dictation.shared";
import { resolveVoiceUnavailableMessage } from "@/utils/server-info-capabilities";
import { dotsRepository } from "@/features/agent-session/bots/device-store";
import { useCustomPetsStore } from "@/features/agent-session/bots/pets/custom-pets-store";
import { customIdOfChoice } from "@/features/agent-session/bots/pets/custom-pets";
import { useHostPetsStore } from "@/features/agent-session/bots/pets/host-pets";
import { PetLibraryHosts } from "@/features/agent-session/bots/pets/host-pets-sync";
import { petForChoice } from "@/features/agent-session/bots/pets/petdex";
import { BotsHostSyncOwner } from "@/features/agent-session/bots/host-sync";
import {
  rawBotLook,
  useBotLookStore,
} from "@/features/agent-session/bots/pets/look-store/look-store";
import { EMPTY_ROSTER, readRoster, type Roster } from "@/features/agent-session/bots/seams/storage";
import { validateBotsConversationTarget } from "@/features/agent-session/bots/amble-workflows/target";
import { prepareBotsSchedule } from "@/features/agent-session/bots/amble-workflows/schedule-enrollment";
import { uncertainSchedules } from "@/features/agent-session/bots/utility-pages/schedule-uncertainty";
import { renderWatchPicture } from "./bot-picture-render";
import { createWatchPictures } from "./bot-pictures";
import { readWatchBots, watchCallBot } from "./bots-source";
import { createWatchOwnerRequests } from "./owner-requests";
import { useWatchQuickAsks, watchQuickAsks } from "./quick-asks";
import { createWatchRoutines } from "./routines-source";
import { ownerWaitingByBot, readWatchRequests } from "./requests-source";
import { createWatchBackgroundRefresh, createWatchConnect } from "./background-refresh";
import { createWatchPresence } from "./presence";
import { createWatchReplySync, watchReplyStamp } from "./reply-sync";
import { planTimelineTailFetch } from "@/timeline/timeline-sync-plan";
import { createWatchBridge } from "./platform";
import { mountWatchCompanion } from "./lifetime";
import type { WatchTarget } from "./controller";
import { WATCH_VOICE_MAX_BYTES } from "./contract";
import { pendingRequestsFor, readPhoneWatchTargets } from "./phone-source";
import { watchCapabilities } from "./capabilities";
import { createWatchLiveCallController } from "./live-call";
import { useWatchLiveCallsSetting } from "./live-calls-setting";
import {
  announceBotCallWatchHandled,
  onBotCallPhoneEnded,
  onBotCallRing,
  ringWatchForBot,
} from "./bot-call-ring";

/** Composition only; hosts retain all RPC, project and provider authority. */
export function WatchCompanionHost() {
  const allowed = useAgeAssuranceAccess();
  const blocked = useAgeAssuranceBlocked();
  const access = useRef(allowed);
  access.current = allowed;
  const refused = useRef(blocked);
  refused.current = blocked;
  const accessChanged = useRef<(() => void) | null>(null);
  useEffect(() => {
    accessChanged.current?.();
  }, [allowed, blocked]);
  // The saved Bots list is otherwise refreshed only while the Bots screen is open. Once a watch
  // has been heard from, keep it in step with the computers so the wrist is not shown old names.
  const [watchInUse, setWatchInUse] = useState(false);
  // One bridge for the app's lifetime. Away from the front, status and actions go on only for
  // accounts the background access check admits.
  useEffect(() => {
    const bridge = createWatchBridge();
    if (!bridge) return;
    const runtime = getHostRuntimeStore();
    const presence = createWatchPresence({
      appActive: () => AppState.currentState === "active",
      admitted: () => access.current,
      refused: () => refused.current,
      probe: createBackgroundAgeProbe(),
      now: Date.now,
    });
    const prepareRefresh = createWatchBackgroundRefresh({
      loaded: () => runtime.boot(),
      serverIds: () => runtime.getHosts().map((host) => host.serverId),
      connect: createWatchConnect({
        ping(serverId) {
          const client = runtime.getClient(serverId);
          return runtime.getSnapshot(serverId)?.connectionStatus === "online" && client?.isConnected
            ? client.measureLatency({ timeoutMs: 3_000 })
            : null;
        },
        reconnect: (serverId) => runtime.refreshConnection(serverId),
      }),
      demand: (serverId) => runtime.acquireDirectoryDemand(serverId),
      current: (serverId) => runtime.hasCurrentAgentSnapshot(serverId),
      now: Date.now,
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    });
    // One recording at a time (the controller enforces it). Audio is streamed, never stored.
    const voices = new Map<string, DictationStreamSender>();
    const connectionFor = (serverId: string) => {
      const snapshot = runtime.getSnapshot(serverId);
      const client = snapshot?.client;
      const session = useSessionStore.getState().sessions[serverId];
      if (!snapshot || !client || session?.client !== client) return null;
      const info = client.getLastServerInfoMessage();
      return {
        // Away from the front, a saved list counts only once it matches the live connection.
        online:
          snapshot.connectionStatus === "online" &&
          client.getConnectionState().status === "connected" &&
          info?.serverId === serverId &&
          (presence.phoneActive() || runtime.hasCurrentAgentSnapshot(serverId)),
        identity: JSON.stringify([
          snapshot.clientGeneration,
          snapshot.connectionEpoch,
          snapshot.activeConnectionId,
          info?.permissions,
        ]),
        permissions: info?.permissions,
      };
    };
    let repliesArrived: (() => void) | null = null;
    const replies = createWatchReplySync({
      chats: () =>
        !presence.permitted()
          ? []
          : runtime.getHosts().flatMap((host) => {
              if (connectionFor(host.serverId)?.online !== true) return [];
              const agents = useSessionStore.getState().sessions[host.serverId]?.agents;
              return Array.from(agents?.values() ?? [], (agent) => ({
                serverId: host.serverId,
                agentId: agent.id,
                stamp: watchReplyStamp(agent),
                running: agent.status === "running" || agent.status === "initializing",
                ready: agent.requiresAttention === true && agent.attentionReason === "finished",
              }));
            }),
      async fetch(serverId, agentId) {
        // The app's own timeline read: it also settles a note the phone sent for the watch.
        const page = await runtime.fetchAgentTimeline(serverId, agentId, planTimelineTailFetch());
        const last = page.entries.findLast((entry) => entry.item.type === "assistant_message");
        return last?.item.type === "assistant_message" ? last.item.text : "";
      },
      changed: () => repliesArrived?.(),
    });
    const readTargets = () =>
      presence.permitted()
        ? readPhoneWatchTargets({
            hosts: runtime.getHosts(),
            sessions: useSessionStore.getState().sessions,
            connection: connectionFor,
            isWorking: (serverId, agent) =>
              selectAgentTurnPresentation(useSessionStore.getState().sessions[serverId], agent.id)
                .isActive,
            reply: (serverId, agent, held) =>
              replies.reply(serverId, agent.id, watchReplyStamp(agent), held),
          })
        : [];
    const readCapabilities = () => {
      const writable = runtime.getHosts().filter((host) => {
        const connection = connectionFor(host.serverId);
        const permissions = connection?.permissions;
        return (
          connection?.online === true &&
          permissions?.includes("workspace.read") === true &&
          permissions?.includes("workspace.write") === true
        );
      });
      const speechReady = writable.some(
        (host) =>
          resolveVoiceUnavailableMessage({
            serverInfo: useSessionStore.getState().sessions[host.serverId]?.serverInfo,
            mode: "dictation",
          }) === null,
      );
      return watchCapabilities({
        connected: writable.length > 0,
        canWrite: writable.length > 0,
        // The computer says whether it can transcribe. An older computer says nothing, and a
        // failed start still reports WATCH_VOICE_UNAVAILABLE.
        speechReady,
        // False only when this iPhone may not act right now.
        phoneActive: presence.permitted(),
        // The Wear OS app has no calls.
        liveCallsEnabled:
          Platform.OS === "ios" &&
          Constants.expoConfig?.extra?.ambleWatchLiveCallsEnabled === true &&
          useWatchLiveCallsSetting.getState().enabled,
        // The optional host runtime serves streamed audio; the default turn-taking call uses the
        // person's existing speech provider and does not require it.
        liveRuntimeReady: true,
      });
    };
    // The Watch calls the phone is ringing for a Bot's call request, by call id.
    const botCallRequests = new Map<string, string>();
    const liveCall = createWatchLiveCallController({
      now: Date.now,
      uuid: Crypto.randomUUID,
      canCall: () => readCapabilities().liveCalls,
      findTarget(targetKey, identity) {
        const target = readTargets().find(
          (row) =>
            JSON.stringify([row.serverId, row.agentId]) === targetKey && row.identity === identity,
        );
        return target ? { targetKey, identity, title: target.title } : null;
      },
      ring(call) {
        const saved = dotsRepository.getSnapshot();
        const botKey = saved.ready ? watchCallBot(saved.data.chats, call.targetKey) : undefined;
        void bridge.ring?.({
          ...(botKey ? { botKey } : {}),
          id: call.id,
          title: call.title,
          state: "ringing",
          startedAt: call.startedAt,
        });
      },
      async start(call) {
        // The watch runs its own foreground audio loop through the phone-relayed voice path.
        const requestId = botCallRequests.get(call.id);
        if (requestId) announceBotCallWatchHandled(requestId);
      },
      declined(call) {
        const requestId = botCallRequests.get(call.id);
        if (requestId) announceBotCallWatchHandled(requestId);
      },
      async stop(call) {
        botCallRequests.delete(call.id);
      },
    });
    // A Bot's call request that rings this iPhone rings the Watch too, for a Bot the Watch shows.
    // Nothing starts until Answer on the Watch, as on the phone.
    const stopBotCallRing = onBotCallRing((ring) => {
      if (!presence.permitted() || ring.expiresAt <= Date.now()) return;
      const call = ringWatchForBot(ring, readTargets(), liveCall);
      if (call) botCallRequests.set(call.id, ring.requestId);
    });
    // The phone's ring ended first: the Watch call is dropped here; the Watch's own ring expires.
    const stopBotCallPhoneEnded = onBotCallPhoneEnded((requestId) => {
      for (const [callId, pending] of botCallRequests) {
        if (pending !== requestId) continue;
        botCallRequests.delete(callId);
        // Still ringing: the phone settled it first, so the watch stops ringing too.
        if (liveCall.decline(callId)) void bridge.ring?.({ id: callId, title: "", state: "ended" });
      }
    });
    // The live connection still grants this computer's workspace to this device.
    const writableTarget = (serverId: string) => {
      const connection = connectionFor(serverId);
      return (
        connection?.online === true &&
        connection.permissions?.includes("workspace.read") === true &&
        connection.permissions?.includes("workspace.write") === true
      );
    };
    const ownerRequests = createWatchOwnerRequests(() =>
      presence.permitted()
        ? runtime.getHosts().flatMap((host) => {
            const connection = connectionFor(host.serverId);
            const client = runtime.getClient(host.serverId);
            const features =
              useSessionStore.getState().sessions[host.serverId]?.serverInfo?.features;
            if (!client || !connection?.online || features?.botOwnerApprovals !== true) return [];
            if (!writableTarget(host.serverId)) return [];
            return [
              {
                serverId: host.serverId,
                identity: connection.identity,
                computer: host.label,
                send: (request: BotOwnerApprovalsRequest) => client.botOwnerApprovals(request),
              },
            ];
          })
        : [],
    );
    const readRequests = (targets: readonly WatchTarget[]) => {
      const saved = dotsRepository.getSnapshot();
      return presence.permitted()
        ? readWatchRequests({
            data: saved.ready ? saved.data : null,
            targets,
            owners: ownerRequests.current(),
            now: Date.now(),
          })
        : [];
    };
    let roster: Roster = EMPTY_ROSTER;
    // Pins and hidden Bots are saved apart from the list and have no change event.
    const reloadRoster = () =>
      readRoster()
        .then((saved) => {
          const changed = JSON.stringify(saved) !== JSON.stringify(roster);
          roster = saved;
          return changed;
        })
        .catch(() => false);
    async function respond(target: WatchTarget, requestId: string, decision: "allow" | "deny") {
      const client = runtime.getClient(target.serverId);
      const session = useSessionStore.getState().sessions[target.serverId];
      const live = session?.agents.get(target.agentId);
      if (!client || !live || session?.client !== client) return false;
      // Allow names the one-time action the phone chose; it is never a lasting allow.
      const { allowActionId, denyActionId } = target.approval ?? {};
      const answer: CrossHostAgentPermissionResponse =
        decision === "allow"
          ? { behavior: "allow", ...(allowActionId ? { selectedActionId: allowActionId } : {}) }
          : { behavior: "deny", ...(denyActionId ? { selectedActionId: denyActionId } : {}) };
      // The same validator the controller used, against the live request list.
      const response = prepareCrossHostPermissionResponse(
        pendingRequestsFor(session, live),
        requestId,
        answer,
      );
      const resolved = await client.respondToPermissionAndWait(
        target.agentId,
        requestId,
        response,
        15000,
        { answeredBy: "person" },
      );
      void dismissChatNotifications(target);
      return (
        resolved.agentId === target.agentId &&
        resolved.requestId === requestId &&
        matchesCrossHostPermissionResolution(resolved.resolution, answer)
      );
    }
    const routines = createWatchRoutines({
      chats(botId) {
        const saved = dotsRepository.getSnapshot();
        if (!saved.ready) return [];
        return saved.data.chats.flatMap((chat) =>
          chat.dotId === botId && chat.serverId && chat.workspaceId && chat.agentId
            ? [
                {
                  serverId: chat.serverId,
                  workspaceId: chat.workspaceId,
                  agentId: chat.agentId,
                  draftId: chat.draftId,
                  dotId: chat.dotId,
                },
              ]
            : [],
        );
      },
      client: (serverId) =>
        presence.permitted() && writableTarget(serverId) ? runtime.getClient(serverId) : null,
      computer: (serverId) =>
        runtime.getHosts().find((host) => host.serverId === serverId)?.label ?? "",
      async prepare(target) {
        const client = runtime.getClient(target.serverId);
        const current = () =>
          presence.permitted() &&
          writableTarget(target.serverId) &&
          runtime.getClient(target.serverId) === client;
        const validated = await validateBotsConversationTarget(target, {
          getClient: () => client,
          isConnected: current,
          isCurrent: current,
        });
        await prepareBotsSchedule(target, { validate: async () => validated });
      },
      uncertain: uncertainSchedules,
    });
    let picturesReady: (() => void) | null = null;
    const pictures = createWatchPictures({
      now: Date.now,
      async art(choice) {
        const custom = customIdOfChoice(choice);
        if (custom !== null) {
          const uri =
            useCustomPetsStore.getState().urls[custom] ??
            (await useHostPetsStore.getState().ensureSheet(custom));
          return uri ? { uri } : null;
        }
        const pet = petForChoice(choice);
        return pet
          ? {
              uri: pet.spritesheetUrl,
              credit: `${pet.displayName} by ${pet.creator} (petdex). CC0, CC BY or CC BY-SA.`,
            }
          : null;
      },
      render: renderWatchPicture,
      async sha256(base64) {
        const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
        const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes);
        return Array.from(new Uint8Array(digest), (byte) =>
          byte.toString(16).padStart(2, "0"),
        ).join("");
      },
      ready: () => picturesReady?.(),
    });
    const cleanup = mountWatchCompanion(bridge, {
      readTargets,
      catchUp: () => replies.sync(),
      // The Wear OS bridge takes one chunk at a time.
      ...(Platform.OS === "ios" ? { voiceBytes: WATCH_VOICE_MAX_BYTES } : {}),
      follow: (target) => replies.follow(target.serverId, target.agentId),
      uuid: Crypto.randomUUID,
      now: Date.now,
      // Rechecked at send time, including a queued send. The controller also compares the
      // target identity (connection, workspace, project); this adds the live host grant and the
      // access gate: the app's own in front, the background check away from it.
      canSend: (target) => presence.permitted() && writableTarget(target.serverId),
      // A request waiting on the person is the one case where a new note waits instead of
      // steering the current turn.
      busy: (target) => target.status === "needsInput",
      // Read when a snapshot is built; a theme change shows on the next publish.
      accent: () => UnistylesRuntime.getTheme().colors.accent,
      capabilities: readCapabilities,
      liveCall,
      heard: () => setWatchInUse(true),
      readRequests,
      routines,
      readQuickAsks: () =>
        presence.permitted() ? watchQuickAsks(useWatchQuickAsks.getState().drafts) : [],
      picture: (rev) => (presence.permitted() ? pictures.data(rev) : null),
      refreshRequests: () => ownerRequests.refresh(),
      async answer(ask, decision) {
        if (!presence.permitted()) return false;
        const route = ask.route;
        if (route.type === "owner")
          return writableTarget(route.serverId)
            ? ownerRequests.decide(route.serverId, route.approvalId, decision)
            : false;
        const target = readTargets().find(
          (row) => row.serverId === route.serverId && row.agentId === route.agentId,
        );
        if (!target || target.approval?.requestId !== route.requestId) return false;
        return respond(target, route.requestId, decision);
      },
      readBots(targets) {
        if (!presence.permitted()) return undefined;
        const saved = dotsRepository.getSnapshot();
        const looks = useBotLookStore.getState();
        return readWatchBots({
          data: saved.ready ? saved.data : null,
          roster,
          targets,
          hosts: runtime.getHosts(),
          online: (serverId) => connectionFor(serverId)?.online === true,
          held: ownerWaitingByBot(readRequests(targets)),
          picture: (choice) => pictures.look(choice),
          rawLook: (serverId) => rawBotLook(looks, serverId ?? looks.lastHost),
        });
      },
      phoneActive: presence.phoneActive,
      admit: presence.admit,
      blocked: presence.blocked,
      prepareRefresh,
      publishable: () =>
        runtime.getHosts().some((host) => runtime.hasCurrentAgentSnapshot(host.serverId)),
      voice: {
        allowed: () => true,
        async start(target, voiceId) {
          // The same check as the phone's own dictation: a computer on cloud voice gets no audio.
          const serverInfo = useSessionStore.getState().sessions[target.serverId]?.serverInfo;
          if (resolveVoiceUnavailableMessage({ serverInfo, mode: "dictation" }) !== null)
            throw new Error("WATCH_VOICE_UNAVAILABLE");
          const client = runtime.getClient(target.serverId);
          if (!client?.isConnected) throw new Error("WATCH_TARGET_UNAVAILABLE");
          const sender = new DictationStreamSender({ client, format: PCM_DICTATION_FORMAT });
          voices.set(voiceId, sender);
          try {
            await sender.restartStream("watch");
          } catch (error) {
            voices.delete(voiceId);
            sender.dispose();
            throw error;
          }
        },
        chunk(voiceId, _seq, audio) {
          const sender = voices.get(voiceId);
          if (!sender) throw new Error("WATCH_VOICE_UNAVAILABLE");
          sender.enqueueSegment(audio);
        },
        async finish(voiceId, finalSeq) {
          const sender = voices.get(voiceId);
          if (!sender) throw new Error("WATCH_VOICE_UNAVAILABLE");
          try {
            return (await sender.finish(finalSeq)).text;
          } finally {
            voices.delete(voiceId);
            sender.dispose();
          }
        },
        cancel(voiceId) {
          const sender = voices.get(voiceId);
          voices.delete(voiceId);
          sender?.cancel();
          sender?.dispose();
        },
      },
      respond,
      async send(target, text, messageId) {
        const client = runtime.getClient(target.serverId);
        const current = readTargets().find(
          (row) =>
            row.serverId === target.serverId &&
            row.agentId === target.agentId &&
            row.identity === target.identity,
        );
        if (!client || !current) throw new Error("WATCH_TARGET_UNAVAILABLE");
        await dispatchComposerAgentMessage({
          client: {
            sendAgentMessage(agentId, message, options) {
              // The composer encodes attachments asynchronously. Recheck at its actual RPC boundary.
              const live = readTargets().find(
                (row) =>
                  row.serverId === target.serverId &&
                  row.agentId === agentId &&
                  row.identity === target.identity,
              );
              if (!live || runtime.getClient(target.serverId) !== client)
                throw new Error("WATCH_TARGET_UNAVAILABLE");
              return client.sendAgentMessage(agentId, message, options);
            },
            uploadFile: (input) => client.uploadFile(input),
            getLastServerInfoMessage: () => client.getLastServerInfoMessage(),
          },
          agentId: target.agentId,
          text,
          messageId,
          attachments: [],
          submission: createMessageSubmissionWriter(target.serverId),
          // Use the phone composer's existing follow-up behavior.
          activeTurnBehavior: "steer",
        });
        void dismissChatNotifications(target);
      },
      subscribe(listener) {
        repliesArrived = () => listener(false);
        const stopSession = useSessionStore.subscribe((next, previous) => {
          let contentChanged = false;
          for (const host of runtime.getHosts()) {
            const current = next.sessions[host.serverId];
            const old = previous.sessions[host.serverId];
            if (current === old) continue;
            if (!current || !old) {
              listener(true);
              return;
            }
            if (
              current.client !== old.client ||
              current.clientGeneration !== old.clientGeneration ||
              current.serverInfo !== old.serverInfo ||
              current.agents !== old.agents ||
              current.workspaces !== old.workspaces ||
              current.hasHydratedAgents !== old.hasHydratedAgents
            ) {
              if (current.agents !== old.agents) void replies.sync();
              listener(true);
              return;
            }
            if (
              current.agentStreamTail !== old.agentStreamTail ||
              current.messageSubmissions !== old.messageSubmissions
            )
              contentChanged = true;
          }
          if (contentChanged) listener(false);
        });
        const stopRuntimeOnly = runtime.subscribeAll(() => listener(true));
        const stopLiveCallsSetting = useWatchLiveCallsSetting.subscribe(() => listener(true));
        const stopRuntime = () => {
          stopRuntimeOnly();
          stopLiveCallsSetting();
        };
        // Leaving the front sends the last state at once; returning rechecks and sends again.
        const appState = AppState.addEventListener("change", (state) => {
          if (state === "active") presence.reset();
          listener(true, true);
          void reloadRoster().then((changed) => (changed ? listener(true) : undefined));
        });
        accessChanged.current = () => listener(true, true);
        const stopBots = dotsRepository.subscribe(() => listener(true));
        const stopLooks = useBotLookStore.subscribe(() => listener(false));
        const stopAsks = useWatchQuickAsks.subscribe(() => listener(false));
        picturesReady = () => listener(true);
        // An imported pet can be replaced on a computer: make its picture again.
        const revisions = new Map<string, string>();
        const stopPets = useHostPetsStore.subscribe((next, previous) => {
          if (next.hosts === previous.hosts) return;
          for (const pet of Object.values(next.hosts).flatMap((library) => library.entries)) {
            const before = revisions.get(pet.id);
            if (before && before !== pet.revision) pictures.forget(`mypet:${pet.id}`);
            revisions.set(pet.id, pet.revision);
          }
          pictures.retry();
          listener(false);
        });
        void Promise.all([dotsRepository.load(), reloadRoster()])
          .then(() => listener(true))
          .catch(() => {});
        return () => {
          stopBots();
          stopLooks();
          stopPets();
          stopAsks();
          picturesReady = null;
          repliesArrived = null;
          stopSession();
          stopRuntime();
          appState.remove();
          accessChanged.current = null;
        };
      },
    });
    return () => {
      cleanup();
      stopBotCallRing();
      stopBotCallPhoneEnded();
      botCallRequests.clear();
      liveCall.dispose();
      replies.clear();
    };
  }, []);
  if (!watchInUse || !allowed) return null;
  return (
    <>
      <BotsHostSyncOwner repository={dotsRepository} />
      <PetLibraryHosts />
    </>
  );
}
