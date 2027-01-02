import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { router, type Href } from "expo-router";
import { useToast } from "@/contexts/toast-context";
import { useVoiceOptional, useVoiceRuntimeOptional } from "@/contexts/voice-context";
import {
  useAgeAssuranceAccess,
  useAgeAssuranceBlocked,
} from "@/features/account-billing/age-assurance";
import { useAllDirectoryDemand } from "@/hooks/use-directory-demand";
import { useAccountServiceState } from "@/features/account-billing/account/session/signed-in";
import { liveCallVoiceFor, useHostKokoroVoices } from "@/features/voice/reply-speech";
import {
  getHostRuntimeStore,
  useHostRegistryLoaded,
  useHostRuntimeConnectionStatuses,
  useHosts,
} from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { hostDisplayName } from "@/types/host-connection";
import { resolveVoiceUnavailableMessage } from "@/utils/server-info-capabilities";
import {
  callPlatformCapabilities,
  isCarPlayConnected,
  microphoneDenied,
  setCarPlaySnapshot,
  showCarPlayNotice,
  subscribeCallPlatform,
  type CarPlayAction,
} from "@/native/call-platform";
import { botVoiceComputerId } from "../agent-session/bots/computer/resolve-computer";
import { dotsRepository } from "../agent-session/bots/device-store";
import { BotsHostSyncOwner } from "../agent-session/bots/host-sync";
import type { DotChat, DotsData } from "../agent-session/bots/model";
import { PetLibraryHosts } from "../agent-session/bots/pets/host-pets-sync";
import { readBotLook } from "../agent-session/bots/pets/look/bot-look";
import { rawBotLook, useBotLookStore } from "../agent-session/bots/pets/look-store/look-store";
import { botCallTarget } from "../agent-session/bots/phone-calls/model";
import { carPlayBallColors } from "./bot-pictures";
import { useCarPlayBotPictures } from "./use-bot-pictures";
import { useCarAccess } from "./use-car-access";
import { usableShortcuts, useCarPlayShortcuts } from "./shortcuts";
import { useCarChatActivity, useCarPinnedChatIds } from "./use-chat-activity";
import { useCarPlayIdleMicrophone } from "./use-idle-microphone";
import { useCarInbox } from "./use-inbox";
import { carPlayRunMessage } from "./routines";
import { useCarRoutines } from "./use-routines";
import { waitForHost } from "./wait-for-host";
import {
  applyCarPlayInterruption,
  buildCarPlaySnapshot,
  CARPLAY_MAX_LIST_ITEMS,
  decideCarPlayStart,
  endsCallOnCarDisconnect,
  pickCarPlayBot,
  type CarPlayBotInput,
  type CarPlayChatInput,
  type CarPlaySetupIssue,
  type CarPlayStartTarget,
} from "./model";

/**
 * App-wide composition for CarPlay: turns Amble's own computers, Bots, chats and voice
 * runtime into the snapshot the car draws, and runs the taps the car sends back through
 * the same access, consent, computer and voice checks as the phone's call button.
 */
export function CarPlayBridge() {
  const capabilities = callPlatformCapabilities();
  if (!capabilities.carplay) return null;
  return <ActiveCarPlayBridge />;
}

function carPlayBots(
  data: DotsData,
  hostNames: ReadonlyMap<string, string>,
  pictures: ReadonlyMap<string, string>,
): CarPlayBotInput[] {
  return data.dots.flatMap((dot) => {
    const name = dot.name.trim();
    if (!name) return [];
    const target = botCallTarget(data, dot.id);
    if (!target) return [];
    return [
      {
        id: dot.id,
        name,
        serverId: target.serverId,
        agentId: target.agentId,
        hostName: hostNames.get(target.serverId) ?? "Computer",
        picture: pictures.get(dot.id) ?? null,
        colors: carPlayBallColors(dot.id, dot.mascot),
      },
    ];
  });
}

function carPlayChats(data: DotsData): (CarPlayChatInput & { workspaceId: string | null })[] {
  const names = new Map(data.dots.map((dot) => [dot.id, dot.name.trim()]));
  return data.chats.flatMap((chat: DotChat) => {
    if (!chat.serverId || !chat.agentId) return [];
    return [
      {
        id: chat.draftId,
        title: chat.title.trim(),
        botId: chat.dotId,
        botName: names.get(chat.dotId) ?? "",
        serverId: chat.serverId,
        agentId: chat.agentId,
        updatedAt: chat.createdAt,
        archived: Boolean(chat.archivedAt),
        workspaceId: chat.workspaceId,
      },
    ];
  });
}

function ActiveCarPlayBridge() {
  const voice = useVoiceOptional();
  const voiceRuntime = useVoiceRuntimeOptional();
  const gateAdmitted = useAgeAssuranceAccess();
  const blocked = useAgeAssuranceBlocked();
  const accountState = useAccountServiceState();
  const dots = useSyncExternalStore(dotsRepository.subscribe, dotsRepository.getSnapshot);
  const hosts = useHosts();
  const hostsLoaded = useHostRegistryLoaded();
  const hostIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const statuses = useHostRuntimeConnectionStatuses(hostIds);
  const hostNames = useMemo(
    () => new Map(hosts.map((host) => [host.serverId, hostDisplayName(host)])),
    [hosts],
  );
  const toast = useToast();

  const [selectedHostId, setSelectedHostId] = useState<string | null>(null);
  const [selectedBotId, setSelectedBotId] = useState<string | null>(null);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<{
    issue: CarPlaySetupIssue;
    message?: string;
  } | null>(null);
  const [interrupted, setInterrupted] = useState(false);
  const [connected, setConnected] = useState(() => isCarPlayConnected());
  const carPlayStartedCall = useRef(false);
  const interruptedRef = useRef(interrupted);
  interruptedRef.current = interrupted;
  const voiceErrorRef = useRef(voiceError);
  voiceErrorRef.current = voiceError;
  const admitted = useCarAccess({ connected, admitted: gateAdmitted, blocked });
  // The Bots list is otherwise refreshed only while a screen that shows it is open. The car is
  // one: while it is connected, keep the list in step with the computers and their conversations.
  const syncForCar = connected && admitted;
  useCarPlayIdleMicrophone(voiceRuntime, connected);
  useAllDirectoryDemand({ serverIds: hostIds, enabled: syncForCar });
  useEffect(() => {
    if (syncForCar) void dotsRepository.load();
  }, [syncForCar]);

  // With the Ball look chosen for a computer, its Bots show their balls, never their Pets.
  const looks = useBotLookStore();
  const petDots = useMemo(
    () =>
      dots.data.dots.filter((dot) => {
        const host = botCallTarget(dots.data, dot.id)?.serverId ?? null;
        return readBotLook(rawBotLook(looks, host)).id !== "orb";
      }),
    [dots.data, looks],
  );
  const pictures = useCarPlayBotPictures(petDots, dots.ready);
  const bots = useMemo(
    () => (dots.ready ? carPlayBots(dots.data, hostNames, pictures) : []),
    [dots.data, dots.ready, hostNames, pictures],
  );
  const savedChats = useMemo(
    () => (dots.ready ? carPlayChats(dots.data) : []),
    [dots.data, dots.ready],
  );
  const chats = useCarChatActivity(savedChats);
  const savedShortcuts = useCarPlayShortcuts((state) => state.shortcuts);
  const shortcuts = useMemo(() => usableShortcuts(savedShortcuts), [savedShortcuts]);
  const [connecting, setConnecting] = useState(false);
  const onlineHostIds = useMemo(
    () => new Set(hostIds.filter((id) => statuses.get(id) === "online")),
    [hostIds, statuses],
  );
  const inbox = useCarInbox({ hostNames, chats, onlineHostIds });
  const routines = useCarRoutines({
    enabled: syncForCar && !blocked,
    bots,
    online: [...onlineHostIds].join(" "),
  });
  // Counts car starts, so End or a later tap drops a start still waiting for its computer.
  const startAttempt = useRef(0);
  const pinnedChatIds = useCarPinnedChatIds(savedChats);

  const voiceActive = !!voice && voice.phase !== "disabled";
  const voiceChat = useMemo(
    () =>
      voiceActive && voice?.activeServerId && voice.activeAgentId
        ? chats.find(
            (chat) =>
              chat.serverId === voice.activeServerId && chat.agentId === voice.activeAgentId,
          )
        : undefined,
    [chats, voice, voiceActive],
  );
  const effectiveActiveChatId = useMemo(() => {
    if (activeChatId && chats.some((chat) => chat.id === activeChatId)) return activeChatId;
    return voiceChat?.id ?? null;
  }, [activeChatId, chats, voiceChat]);
  const activeChat = useMemo(
    () => chats.find((chat) => chat.id === effectiveActiveChatId),
    [chats, effectiveActiveChatId],
  );
  const activeBotId = useMemo(() => {
    if (!voiceActive) return null;
    if (voiceChat) return voiceChat.botId;
    return (
      bots.find(
        (bot) => bot.serverId === voice?.activeServerId && bot.agentId === voice?.activeAgentId,
      )?.id ?? null
    );
  }, [bots, voice?.activeAgentId, voice?.activeServerId, voiceActive, voiceChat]);

  const voiceBot = pickCarPlayBot(bots.slice(0, CARPLAY_MAX_LIST_ITEMS), {
    selected: selectedBotId ?? activeBotId,
  });
  const voiceDot = dots.data.dots.find((dot) => dot.id === voiceBot?.id);
  const voiceComputerId = voiceDot ? botVoiceComputerId(voiceDot, dots.data) : null;
  const voiceComputerOnline =
    voiceComputerId !== null && statuses.get(voiceComputerId) === "online";
  const hostVoices = useHostKokoroVoices(
    syncForCar && voiceComputerOnline ? voiceComputerId : null,
  );
  const voicePicker = useMemo(() => {
    if (!voiceDot || hostVoices.length === 0) return null;
    const choices = [
      { id: "default", label: "Computer default" },
      ...hostVoices
        .filter((option) => liveCallVoiceFor(option.id).voice)
        .map(({ id, label }) => ({ id, label })),
    ];
    const saved = liveCallVoiceFor(voiceDot.voice);
    return {
      botId: voiceDot.id,
      selectedVoiceId: saved.voice ? (voiceDot.voice ?? "default") : "default",
      choices,
    };
  }, [hostVoices, voiceDot]);

  const snapshot = useMemo(
    () =>
      buildCarPlaySnapshot({
        signedIn:
          accountState === "signed-in" ? true : accountState === "signed-out" ? false : "unknown",
        accessBlocked: blocked,
        admitted,
        hostsLoaded,
        hosts: hosts.map((host) => ({
          id: host.serverId,
          name: hostNames.get(host.serverId) ?? hostDisplayName(host),
          online: statuses.get(host.serverId) === "online",
        })),
        bots,
        chats,
        chatsLoading: !dots.ready,
        pinnedChatIds,
        shortcuts,
        jobs: inbox.jobs,
        routines: routines.routines,
        connecting,
        selectedHostId,
        selectedBotId,
        activeChatId: effectiveActiveChatId,
        voiceAvailable: !!voice,
        microphoneDenied: microphoneDenied(),
        voicePicker,
        voice: {
          phase: voice?.phase ?? "disabled",
          active: voiceActive,
          muted: voice?.isMuted ?? false,
          activeBotId,
          chatTitle: activeChat?.title ?? null,
          // A computer lost mid-call is said on the car until it is back.
          error:
            voiceError ??
            (voiceActive && voice?.activeServerId && statuses.get(voice.activeServerId) !== "online"
              ? { issue: "hostOffline" as const }
              : voice?.turnFailed
                ? { issue: "turnFailed" as const }
                : null),
          interrupted,
        },
      }),
    [
      accountState,
      activeBotId,
      activeChat?.title,
      admitted,
      blocked,
      bots,
      chats,
      connecting,
      dots.ready,
      shortcuts,
      effectiveActiveChatId,
      hostNames,
      hosts,
      hostsLoaded,
      inbox.jobs,
      interrupted,
      pinnedChatIds,
      routines.routines,
      selectedBotId,
      selectedHostId,
      statuses,
      voice,
      voiceActive,
      voiceError,
      voicePicker,
    ],
  );
  const snapshotJson = useMemo(() => JSON.stringify(snapshot), [snapshot]);
  const snapshotJsonRef = useRef(snapshotJson);
  snapshotJsonRef.current = snapshotJson;

  useEffect(() => {
    setCarPlaySnapshot(snapshotJson);
  }, [snapshotJson]);

  // A call that ends (End, a blocked interruption, the computer going away) is no longer one
  // the car started, and no longer interrupted: a later call from the phone or Siri must not
  // inherit either, or it would show Error or be hung up when the car disconnects.
  useEffect(() => {
    if (voiceActive) return;
    carPlayStartedCall.current = false;
    setInterrupted(false);
  }, [voiceActive]);

  // A conversation that starts (from the phone, Siri or the car's Listen) clears the older
  // car error. Only the transition into an active call clears it: a refusal while a call is
  // already live still needs to reach the car's Error state.
  const wasVoiceActive = useRef(false);
  useEffect(() => {
    if (voiceActive && !wasVoiceActive.current && voiceError) setVoiceError(null);
    wasVoiceActive.current = voiceActive;
  }, [voiceActive, voiceError]);

  const resolveTarget = useCallback(
    (kind: "listen" | "newCall" | "openChat", id?: string): CarPlayStartTarget | null => {
      if (kind === "openChat") {
        const chat = chats.find((row) => row.id === id);
        if (!chat) return null;
        return {
          botId: chat.botId,
          serverId: chat.serverId,
          agentId: chat.agentId,
          chatId: chat.id,
        };
      }
      const chat = kind === "listen" && activeChat ? activeChat : undefined;
      if (chat) {
        return {
          botId: chat.botId,
          serverId: chat.serverId,
          agentId: chat.agentId,
          chatId: chat.id,
        };
      }
      const bot = pickCarPlayBot(bots, {
        tapped: kind === "newCall" ? id : undefined,
        selected: selectedBotId ?? snapshot.selectedBotId,
      });
      if (!bot) return null;
      return { botId: bot.id, serverId: bot.serverId, agentId: bot.agentId };
    },
    [activeChat, bots, chats, selectedBotId, snapshot.selectedBotId],
  );

  // In a car the phone is often locked and still reconnecting: give the computer a moment.
  // Null when End or a later tap dropped this start meanwhile.
  const reachHost = useCallback(
    async (target: CarPlayStartTarget | null, attempt: number): Promise<boolean | null> => {
      if (!target) return false;
      if (statuses.get(target.serverId) === "online") return true;
      if (!admitted || blocked || voiceActive) return false;
      setConnecting(true);
      const online = await waitForHost(getHostRuntimeStore(), target.serverId);
      if (attempt !== startAttempt.current) return null;
      setConnecting(false);
      return online;
    },
    [admitted, blocked, statuses, voiceActive],
  );

  const startTarget = useCallback(
    async (target: CarPlayStartTarget | null) => {
      const attempt = ++startAttempt.current;
      // Says the car's screen back, so it never waits on a state that will not change.
      const restate = () => setCarPlaySnapshot(snapshotJsonRef.current);
      if (!voice) {
        restate();
        return false;
      }
      const hostOnline = await reachHost(target, attempt);
      if (hostOnline === null) return false;
      const decision = decideCarPlayStart({
        target,
        admitted,
        accessBlocked: blocked,
        botsReady: dots.ready,
        voiceAvailable: true,
        activeCall: voiceActive,
        activeServerId: voice.activeServerId,
        activeAgentId: voice.activeAgentId,
        hostOnline,
        voiceReadiness: target
          ? resolveVoiceUnavailableMessage({
              serverInfo: useSessionStore.getState().sessions[target.serverId]?.serverInfo,
              mode: "voice",
            })
          : null,
        microphoneDenied: microphoneDenied(),
      });
      if (decision.kind === "wait") {
        toast.show(decision.message);
        restate();
        return false;
      }
      if (decision.kind === "refuse") {
        setVoiceError({ issue: decision.issue, message: decision.message });
        toast.error(decision.message);
        return false;
      }
      const { serverId, agentId, botId } = decision.target;
      setVoiceError(null);
      setInterrupted(false);
      if (decision.target.chatId) setActiveChatId(decision.target.chatId);
      else if (decision.target.botId) setActiveChatId(null);
      // A chat or a plain agent opens on its own screen; a Bot's call on the Bots screen.
      if (target?.chatId || !botId) {
        router.push({
          pathname: "/h/[serverId]/agent/[agentId]",
          params: { serverId, agentId },
        } as Href);
      } else {
        router.push({ pathname: "/dots", params: { specialist: botId } });
      }
      const dot = dotsRepository.getSnapshot().data.dots.find((row) => row.id === botId);
      const saved = liveCallVoiceFor(dot?.voice);
      carPlayStartedCall.current = true;
      try {
        if (saved.voice) await voice.startVoice(serverId, agentId, { voice: saved.voice });
        else await voice.startVoice(serverId, agentId);
        setVoiceError(null);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Could not start the call.";
        const issue = /microphone|permission|allow microphone/i.test(message)
          ? "microphoneDenied"
          : "voiceUnavailable";
        setVoiceError({ issue, message });
        toast.error(message);
        carPlayStartedCall.current = false;
        return false;
      }
      return true;
    },
    [admitted, blocked, dots.ready, reachHost, toast, voice, voiceActive],
  );

  // A tapped Bot also becomes the selected one, as a tap on the Voice tab makes it.
  const startNewCall = useCallback(
    async (botId?: string) => {
      const tapped = bots.find((row) => row.id === botId);
      if (tapped) {
        setSelectedBotId(tapped.id);
        setSelectedHostId(tapped.serverId);
      }
      await startTarget(resolveTarget("newCall", botId));
    },
    [bots, resolveTarget, startTarget],
  );

  // Calls the selected Bot, then sends it the saved prompt as the person's own message.
  const runShortcut = useCallback(
    async (shortcutId: string) => {
      const shortcut = shortcuts.find((row) => row.id === shortcutId);
      const target = resolveTarget("newCall");
      if (!shortcut || !target) {
        setCarPlaySnapshot(snapshotJsonRef.current);
        return;
      }
      if (!(await startTarget(target))) return;
      const client = getHostRuntimeStore().getClient(target.serverId);
      try {
        if (!client) throw new Error("Computer disconnected");
        await client.sendAgentMessage(target.agentId, shortcut.prompt);
      } catch {
        voiceRuntime?.onVoiceTurnFailed(target.serverId);
        toast.error("Could not send the shortcut.");
      }
    },
    [resolveTarget, shortcuts, startTarget, toast, voiceRuntime],
  );

  const selectHost = useCallback(
    (hostId: string) => {
      const host = hosts.find((row) => row.serverId === hostId);
      if (!host) return;
      setSelectedHostId(host.serverId);
      const chosen = selectedBotId ? bots.find((row) => row.id === selectedBotId) : undefined;
      if (!chosen || chosen.serverId !== host.serverId) {
        const first = bots.find((row) => row.serverId === host.serverId);
        setSelectedBotId(first?.id ?? null);
      }
      setVoiceError(null);
    },
    [bots, hosts, selectedBotId],
  );

  const endCall = useCallback(async () => {
    startAttempt.current += 1;
    setConnecting(false);
    setVoiceError(null);
    setInterrupted(false);
    carPlayStartedCall.current = false;
    await voice?.stopVoice().catch(() => undefined);
  }, [voice]);

  // An agent from the Inbox that is not a Bot is called like any chat.
  const talkTo = useCallback(
    async (jobId: string) => {
      const job = inbox.jobs.find((row) => row.id === jobId);
      if (!job) {
        setCarPlaySnapshot(snapshotJsonRef.current);
        return;
      }
      const chat = chats.find(
        (row) => row.serverId === job.serverId && row.agentId === job.agentId,
      );
      await startTarget(
        chat
          ? { botId: chat.botId, serverId: job.serverId, agentId: job.agentId, chatId: chat.id }
          : { botId: "", serverId: job.serverId, agentId: job.agentId },
      );
    },
    [chats, inbox.jobs, startTarget],
  );

  const answer = useCallback(
    async (jobId: string, requestId: string, choiceId: string) => {
      if (!admitted || blocked) return;
      const sent = await inbox.answer(jobId, requestId, choiceId);
      if (!sent) toast.error("That request could not be answered. Check your iPhone.");
    },
    [admitted, blocked, inbox, toast],
  );

  const selectVoice = useCallback(
    async (botId: string, voiceId: string) => {
      if (
        !isCarPlayConnected() ||
        !snapshot.voicePicker ||
        snapshot.voicePicker.botId !== botId ||
        !snapshot.voicePicker.choices.some((choice) => choice.id === voiceId)
      )
        return;
      const current = dotsRepository.getSnapshot();
      const dot = current.data.dots.find((row) => row.id === botId);
      if (!dot || botVoiceComputerId(dot, current.data) !== voiceComputerId) return;
      const savedVoice = voiceId === "default" ? undefined : voiceId;
      if (dot.voice === savedVoice) return;
      const changed = dotsRepository.change((data) => ({
        ...data,
        dots: data.dots.map((row) => (row.id === botId ? { ...row, voice: savedVoice } : row)),
      }));
      if (changed) await dotsRepository.flush();
      if (!changed || dotsRepository.getSnapshot().status !== "saved")
        toast.error("Could not save the Bot's voice.");
    },
    [snapshot.voicePicker, toast, voiceComputerId],
  );

  const runRoutine = useCallback(
    async (botId: string, routineId: string) => {
      if (!admitted || blocked) return;
      const result = await routines.run(botId, routineId, (late) =>
        showCarPlayNotice(carPlayRunMessage(late)),
      );
      showCarPlayNotice(carPlayRunMessage(result));
    },
    [admitted, blocked, routines],
  );

  const performAction = useCallback(
    async (action: CarPlayAction) => {
      switch (action.type) {
        case "listen":
          await startTarget(resolveTarget("listen"));
          return;
        case "newCall":
          await startNewCall(action.botId);
          return;
        case "openChat": {
          const target = resolveTarget("openChat", action.chatId);
          if (target) setActiveChatId(action.chatId);
          await startTarget(target);
          return;
        }
        case "talk":
          await talkTo(action.jobId);
          return;
        case "answer":
          await answer(action.jobId, action.requestId, action.choiceId);
          return;
        case "shortcut":
          await runShortcut(action.shortcutId);
          return;
        case "runRoutine":
          await runRoutine(action.botId, action.routineId);
          return;
        case "selectBot": {
          const bot = bots.find((row) => row.id === action.botId);
          if (!bot) return;
          setSelectedBotId(bot.id);
          setSelectedHostId(bot.serverId);
          setVoiceError(null);
          return;
        }
        case "selectVoice":
          await selectVoice(action.botId, action.voiceId);
          return;
        case "selectHost":
          selectHost(action.hostId);
          return;
        case "toggleMicrophone":
          voice?.toggleMute();
          return;
        case "stopReply":
          voice?.stopSpeaking();
          return;
        case "end":
          await endCall();
          return;
      }
    },
    [
      answer,
      bots,
      endCall,
      resolveTarget,
      runRoutine,
      runShortcut,
      selectHost,
      selectVoice,
      startNewCall,
      startTarget,
      talkTo,
      voice,
    ],
  );
  const performActionRef = useRef(performAction);
  performActionRef.current = performAction;

  useEffect(() => {
    // The car may have connected or left between the first render and this subscription.
    setConnected(isCarPlayConnected());
    return subscribeCallPlatform((event) => {
      switch (event.type) {
        case "carPlayState":
          setConnected(event.connected);
          if (event.connected) {
            setCarPlaySnapshot(snapshotJsonRef.current);
            getHostRuntimeStore().ensureConnectedAll({ verify: true });
            // A call muted on the phone is unmuted for the driver.
            if (voice?.isMuted && voiceActive) voice.toggleMute();
          } else if (
            endsCallOnCarDisconnect({
              startedFromCar: carPlayStartedCall.current,
              phoneInForeground: event.phoneInForeground,
            })
          ) {
            carPlayStartedCall.current = false;
            void voice?.stopVoice().catch(() => undefined);
          }
          return;
        case "carPlayAction":
          void performActionRef.current(event.action);
          return;
        case "audioInterruption":
          {
            const next = applyCarPlayInterruption(
              { interrupted: interruptedRef.current, error: voiceErrorRef.current },
              event.phase,
              voiceActive,
            );
            setInterrupted(next.interrupted);
            if (next.error !== voiceErrorRef.current) setVoiceError(next.error);
          }
          return;
        default:
          return;
      }
    });
  }, [voice, voiceActive]);

  // With "Call when CarPlay opens" on, once for each connection, when the Bots are there.
  const callOnOpen = useCarPlayShortcuts((state) => state.callOnOpen);
  const calledOnOpen = useRef(false);
  useEffect(() => {
    if (!connected) {
      calledOnOpen.current = false;
      return;
    }
    if (!callOnOpen || calledOnOpen.current || !admitted || !voice || bots.length === 0) return;
    calledOnOpen.current = true;
    if (!voiceActive) void startNewCall();
  }, [admitted, bots.length, callOnOpen, connected, startNewCall, voice, voiceActive]);

  // Keep `connected` fresh when a build reads it before the subscription callback.
  useEffect(() => {
    if (connected) setCarPlaySnapshot(snapshotJsonRef.current);
  }, [connected]);

  return (
    <>
      {syncForCar ? <BotsHostSyncOwner repository={dotsRepository} /> : null}
      <PetLibraryHosts />
    </>
  );
}
