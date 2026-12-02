import { expect, test, vi } from "vitest";
import { observeVoiceTimelineMembership } from "./timeline-observation";

test("keeps a closed voice chat in the same owner, removes it on stop, and never crosses hosts", () => {
  let snapshot = { phase: "listening", activeServerId: "host-one", activeAgentId: "voice-agent" };
  let voiceChanged = () => {};
  let chatsChanged = (_ids: string[]) => {};
  const replace = vi.fn();
  const stopOpen = vi.fn();
  const stopVoice = vi.fn();
  const dispose = observeVoiceTimelineMembership({
    serverId: "host-one",
    replace,
    observeOpenChats(listener) {
      chatsChanged = listener;
      listener(["open-agent"]);
      return stopOpen;
    },
    voice: {
      getSnapshot: () => snapshot,
      subscribe(listener) {
        voiceChanged = listener;
        return stopVoice;
      },
    },
  });
  expect(replace).toHaveBeenLastCalledWith(["open-agent", "voice-agent"]);
  chatsChanged([]);
  expect(replace).toHaveBeenLastCalledWith(["voice-agent"]);
  snapshot = { ...snapshot, activeServerId: "another-host" };
  voiceChanged();
  expect(replace).toHaveBeenLastCalledWith([]);
  snapshot = { ...snapshot, activeServerId: "host-one", phase: "disabled" };
  voiceChanged();
  expect(replace).toHaveBeenCalledTimes(3);
  dispose();
  chatsChanged(["late-agent"]);
  voiceChanged();
  expect(replace).toHaveBeenCalledTimes(3);
  expect(stopOpen).toHaveBeenCalledOnce();
  expect(stopVoice).toHaveBeenCalledOnce();
});

test("does not resubscribe or publish for volume/caption updates or duplicate open tabs", () => {
  let changed = () => {};
  const replace = vi.fn();
  const stop = observeVoiceTimelineMembership({
    serverId: "host-one",
    replace,
    observeOpenChats(listener) {
      listener(["agent-one", "agent-one"]);
      return () => {};
    },
    voice: {
      getSnapshot: () => ({
        phase: "playing",
        activeServerId: "host-one",
        activeAgentId: "agent-one",
      }),
      subscribe(listener) {
        changed = listener;
        return () => {};
      },
    },
  });
  changed();
  changed();
  expect(replace).toHaveBeenCalledExactlyOnceWith(["agent-one"]);
  stop();
});

test("activates the same owner's visible consumer and releases it even when the open-tab set stays equal", () => {
  let snapshot = { phase: "disabled", activeServerId: "host-one", activeAgentId: "agent-one" };
  let changed = () => {};
  const replaceVoice = vi.fn();
  const replace = vi.fn();
  const stop = observeVoiceTimelineMembership({
    serverId: "host-one",
    replace,
    replaceVoice,
    observeOpenChats(listener) {
      listener(["agent-one"]);
      return () => {};
    },
    voice: {
      getSnapshot: () => snapshot,
      subscribe(listener) {
        changed = listener;
        return () => {};
      },
    },
  });
  snapshot = { ...snapshot, phase: "listening" };
  changed();
  expect(replaceVoice).toHaveBeenLastCalledWith(["agent-one"]);
  snapshot = { ...snapshot, phase: "disabled" };
  changed();
  expect(replaceVoice).toHaveBeenLastCalledWith([]);
  expect(replace).toHaveBeenCalledOnce();
  stop();
});
