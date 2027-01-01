/**
 * Every dictation in the app, by computer and chat. A dictation belongs to its chat rather than to
 * the composer showing it, so switching chats or closing a composer does not stop the recording.
 * Transcripts go to a composer on screen first, then any open one, and otherwise into the chat's
 * draft. Nothing is sent for the user unless that composer is on screen.
 *
 * Follows Paseo's dictation store (getpaseo/paseo, Apache-2.0).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo } from "react";
import { create } from "zustand";
import type { UseDictationResult } from "@/hooks/use-dictation.shared";
import { i18n } from "@/i18n/i18next";

export interface DictationTarget {
  serverId: string;
  chatKey: string;
}

export interface DictationComposer {
  /** In front of the user. A composer stays mounted while hidden. */
  onScreen: boolean;
  receiveTranscript: (text: string) => void;
  receivePartial: ((text: string) => void) | undefined;
  receiveError: (error: Error) => void;
  canStart: () => boolean;
  canConfirm: () => boolean;
  /**
   * Writes a transcript into the draft after this composer is gone. Absent when the draft goes
   * with the composer, as in a chat that does not exist yet.
   */
  writeToDraft: ((text: string) => void) | undefined;
}

interface SessionState {
  targets: Record<string, DictationTarget>;
  results: Record<string, UseDictationResult>;
  /** Per target: how many composers show it, and whether any is on screen. */
  attached: Record<string, { count: number; onScreen: boolean }>;
}

export const useDictationSessions = create<SessionState>(() => ({
  targets: {},
  results: {},
  attached: {},
}));

interface ComposerRef {
  readonly current: DictationComposer;
}
const composers = new Map<string, ComposerRef[]>();
const draftWriters = new Map<string, (text: string) => void>();
const starting = new Set<string>();

export const dictationKey = (target: DictationTarget) => `${target.serverId}\n${target.chatKey}`;

export function ensureDictationTarget(target: DictationTarget): void {
  const key = dictationKey(target);
  useDictationSessions.setState((state) =>
    state.targets[key] ? state : { targets: { ...state.targets, [key]: target } },
  );
}

function publishAttached(key: string): void {
  const list = composers.get(key) ?? [];
  const next = { count: list.length, onScreen: list.some((item) => item.current.onScreen) };
  useDictationSessions.setState((state) => {
    const known = state.attached[key];
    if (known?.count === next.count && known.onScreen === next.onScreen) return state;
    return { attached: { ...state.attached, [key]: next } };
  });
}

export function findDictationComposer(key: string): DictationComposer | undefined {
  const list = composers.get(key) ?? [];
  return (list.findLast((item) => item.current.onScreen) ?? list.at(-1))?.current;
}

/** True while a transcript for this chat has somewhere to go. */
export function hasDictationDestination(key: string): boolean {
  return !!composers.get(key)?.length || draftWriters.has(key);
}

export function deliverDictationTranscript(key: string, text: string): void {
  const composer = findDictationComposer(key);
  if (composer) return composer.receiveTranscript(text);
  const write = draftWriters.get(key);
  // Throwing leaves the recording on this device.
  if (!write) throw new Error(i18n.t("common.errors.unexpectedDictationError"));
  write(text);
}

export function removeDictationTarget(key: string): void {
  draftWriters.delete(key);
  useDictationSessions.setState((state) => {
    const targets = { ...state.targets };
    const results = { ...state.results };
    delete targets[key];
    delete results[key];
    return { targets, results };
  });
}

/** Is the microphone in use for any chat other than `exceptKey`? */
export function isDictationRecordingElsewhere(exceptKey: string | null): boolean {
  const { results } = useDictationSessions.getState();
  return [...starting, ...Object.keys(results).filter((key) => results[key].isRecording)].some(
    (key) => key !== exceptKey,
  );
}

const ignore = async () => {};
const IDLE: UseDictationResult = {
  isRecording: false,
  isRecordingActive: () => false,
  isProcessing: false,
  partialTranscript: "",
  volume: 0,
  duration: 0,
  error: null,
  startError: null,
  clearStartError: () => {},
  status: { kind: "idle" },
  startDictation: ignore,
  cancelDictation: ignore,
  confirmDictation: ignore,
  retryFailedDictation: ignore,
  discardFailedDictation: () => {},
  canSaveRecording: false,
  saveRecording: ignore,
  keepDictation: () => {},
  isRestoring: false,
  reset: () => {},
};

/** A composer's view of its chat's dictation. */
export function useComposerDictation(
  serverId: string | undefined,
  chatKey: string | undefined,
  composer: DictationComposer,
): UseDictationResult {
  const key = serverId && chatKey ? dictationKey({ serverId, chatKey }) : null;
  // One per chat: when this composer moves to another chat, the chat it left keeps its own
  // callbacks, so its transcript is never written into the next chat's draft.
  // Filled by the layout effect below, before anything reads it.
  const composerRef = useMemo(
    () => ({ key, current: undefined as unknown as DictationComposer }),
    [key],
  );
  useLayoutEffect(() => {
    composerRef.current = composer;
  });

  useEffect(() => {
    if (!serverId || !chatKey) return;
    const target = { serverId, chatKey };
    const id = dictationKey(target);
    ensureDictationTarget(target);
    composers.set(id, [...(composers.get(id) ?? []), composerRef]);
    publishAttached(id);
    return () => {
      const { writeToDraft } = composerRef.current;
      if (writeToDraft) draftWriters.set(id, writeToDraft);
      composers.set(
        id,
        (composers.get(id) ?? []).filter((item) => item !== composerRef),
      );
      publishAttached(id);
    };
  }, [serverId, chatKey, composerRef]);

  useEffect(() => {
    if (key) publishAttached(key);
  }, [key, composer.onScreen]);

  const result = useDictationSessions((state) => (key ? state.results[key] : undefined)) ?? IDLE;

  const startSession = result.startDictation;
  const startDictation = useCallback(async () => {
    if (!key) return;
    if (isDictationRecordingElsewhere(key)) {
      composerRef.current.receiveError(new Error(i18n.t("message.dictation.microphoneBusy")));
      return;
    }
    starting.add(key);
    try {
      await startSession();
    } finally {
      starting.delete(key);
    }
  }, [key, startSession, composerRef]);

  return { ...result, startDictation };
}
