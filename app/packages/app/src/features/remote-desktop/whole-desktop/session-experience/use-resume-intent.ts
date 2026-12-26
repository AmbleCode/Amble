import { useEffect, useState, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import {
  NATIVE_RESUME_WINDOW_MS,
  WEB_RESUME_WINDOW_MS,
  createResumeIntents,
  type ResumeIntent,
} from "./resume-intent";

/** One in-memory store per app run. Never persisted, so a restart forgets every intent. */
export const resumeIntents = createResumeIntents({
  windowMs: Platform.OS === "web" ? WEB_RESUME_WINDOW_MS : NATIVE_RESUME_WINDOW_MS,
});

/** The live resume intent for a computer; re-renders when it is set, cleared or lapses. */
export function useResumeIntent(serverId: string): ResumeIntent | null {
  const intent = useSyncExternalStore(
    resumeIntents.subscribe,
    () => resumeIntents.read(serverId),
    () => null,
  );
  const [, expire] = useState(0);
  useEffect(() => {
    if (!intent) return;
    const timer = setTimeout(
      () => expire((value) => value + 1),
      resumeIntents.remainingMs(serverId),
    );
    return () => clearTimeout(timer);
  }, [intent, serverId]);
  return intent;
}
