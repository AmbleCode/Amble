// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  applyLivePartial,
  beginLiveDictation,
  cancelLiveDictation,
  countSpokenWords,
  failLiveDictation,
  settleLiveDictation,
  type LiveDictationSession,
} from "./live-dictation-draft";

export interface LiveDictationMessages {
  started: string;
  done: (wordCount: number) => string;
  failedKept: string;
  failedNothing: string;
}

export interface UseLiveDictationDraftOptions {
  /** False for the terminal input mode: no session is ever started. */
  enabled: boolean;
  /** The draft as it is right now. */
  getDraft: () => string;
  /** Writes the draft (text only; the caller owns selection and height). */
  replaceText: (text: string) => void;
  isDictating: boolean;
  isProcessing: boolean;
  status: string;
  messages: LiveDictationMessages;
  /** The chat's kept-recording key, or null when recordings are not kept. */
  resumeKey?: string | null;
}

/**
 * Sessions whose composer closed before the transcript arrived. The live words stay in the draft;
 * the next composer for the chat uses the session so a retried transcript replaces them.
 */
const left = new Map<string, LiveDictationSession>();

/** The draft without the live words of a session whose composer is gone, and forgets it. */
export function takeLeftLiveDraft(key: string, draft: string): string {
  const session = left.get(key);
  left.delete(key);
  return session ? settleLiveDictation(session, draft) : draft;
}

export function forgetLeftLiveDraft(key: string): void {
  left.delete(key);
}

export interface LiveDictationDraft {
  /** A live session is open: the input stays visible while the recording controls dock below. */
  isLive: boolean;
  /**
   * One short sentence for a polite live region. It changes when recording starts, finishes or
   * fails. Partial words are never announced; the editable draft is the source of truth.
   */
  announcement: string;
  onPartialTranscript: (partial: string) => void;
  /** The draft to apply the final transcript to, so live text is replaced, not duplicated. */
  settle: (finalText: string) => string;
  /** Restore the draft as it was before recording. */
  cancel: () => void;
  /** End the session but keep the text (discarding a failed recording's audio). */
  keepText: () => void;
}

export function useLiveDictationDraft(options: UseLiveDictationDraftOptions): LiveDictationDraft {
  const { enabled, isDictating, isProcessing, status } = options;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const sessionRef = useRef<LiveDictationSession | null>(null);
  const wasDictatingRef = useRef(false);
  const [isLive, setIsLive] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const end = useCallback(() => {
    left.delete(optionsRef.current.resumeKey ?? "");
    sessionRef.current = null;
    setIsLive(false);
  }, []);

  const onPartialTranscript = useCallback((partial: string) => {
    const session = sessionRef.current;
    if (!session) return;
    const step = applyLivePartial(session, optionsRef.current.getDraft(), partial);
    sessionRef.current = step.session;
    if (step.draft !== null) optionsRef.current.replaceText(step.draft);
  }, []);

  const settle = useCallback(
    (finalText: string) => {
      const session = sessionRef.current ?? left.get(optionsRef.current.resumeKey ?? "");
      const draft = optionsRef.current.getDraft();
      if (!session) return draft;
      const value = settleLiveDictation(session, draft);
      end();
      if (finalText) {
        setAnnouncement(optionsRef.current.messages.done(countSpokenWords(finalText)));
      }
      return value;
    },
    [end],
  );

  // Also runs when this composer moves on to another chat without being remounted.
  const { resumeKey } = options;
  useEffect(
    () => () => {
      if (resumeKey && sessionRef.current) left.set(resumeKey, sessionRef.current);
      sessionRef.current = null;
      wasDictatingRef.current = false;
      setIsLive(false);
    },
    [resumeKey],
  );

  const cancel = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    const restored = cancelLiveDictation(session, optionsRef.current.getDraft());
    end();
    if (restored !== null) optionsRef.current.replaceText(restored);
  }, [end]);

  useEffect(() => {
    if (!enabled) return;
    if (isDictating && !wasDictatingRef.current && !sessionRef.current) {
      // A composer opened on a running recording carries on with the words already in the draft.
      const key = optionsRef.current.resumeKey ?? "";
      sessionRef.current = left.get(key) ?? beginLiveDictation(optionsRef.current.getDraft());
      left.delete(key);
      setIsLive(true);
      setAnnouncement(optionsRef.current.messages.started);
    }
    wasDictatingRef.current = isDictating;
  }, [enabled, isDictating, resumeKey]);

  useEffect(() => {
    const session = sessionRef.current;
    if (!session) return;
    if (status === "failed") {
      if (session.failed) return;
      sessionRef.current = failLiveDictation(session);
      const { failedKept, failedNothing } = optionsRef.current.messages;
      setAnnouncement(session.written === null ? failedNothing : failedKept);
      return;
    }
    // Recording stopped with neither a transcript nor a cancel (access revoked, host changed):
    // put the draft back, unless a failure has already left recognised text in it.
    if (status === "idle" && !isDictating && !isProcessing) {
      const restored = session.failed
        ? null
        : cancelLiveDictation(session, optionsRef.current.getDraft());
      end();
      if (restored !== null) optionsRef.current.replaceText(restored);
    }
  }, [status, isDictating, isProcessing, end]);

  return useMemo(
    () => ({ isLive, announcement, onPartialTranscript, settle, cancel, keepText: end }),
    [isLive, announcement, onPartialTranscript, settle, cancel, end],
  );
}
