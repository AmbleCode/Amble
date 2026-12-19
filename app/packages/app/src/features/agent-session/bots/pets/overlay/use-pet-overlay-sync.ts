import { useEffect, useRef, useState } from "react";
import type { PetEntry } from "../petdex";
import { usePetBeats } from "../pet-beats";
import { usePetPrefsStore } from "../pet-prefs-store";
import type { PetState } from "../pet-sheet";
import { nextScaleFromWheel, PET_BASE_SIZE } from "../pet-state";
import { petSheetBlob } from "../pet-sheet-blobs";
import { getQuickAskBridge } from "@/features/navigation/desktop-background/bridge";
import { getPetOverlayBridge } from "./bridge";
import { usePetAskLine } from "../ask/pet-ask";
import { PET_OVERLAY_SHEET_UNREADABLE, usePetDesktopProblems } from "./pet-desktop-problems";
import {
  overlayWindowSize,
  readOverlayControl,
  resizeAnchoredAtFeet,
  type OverlayState,
} from "./overlay-protocol";

const DEFAULT_MARGIN = 24;

function isPetInUse(error: unknown): boolean {
  return error instanceof Error && error.message.includes("PET_OVERLAY_IN_USE");
}
/** Each further pop-out starts this far from the last, so new windows do not stack exactly. */
const CASCADE_STEP = 36;

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result)));
    reader.addEventListener("error", () => reject(reader.error ?? new Error("read failed")));
    reader.readAsDataURL(blob);
  });
}

/**
 * What the pop-out window draws for a pet. A catalog sheet is its own address. An imported sheet
 * only has a blob address that belongs to this window, so it is sent as a data URL; null until read.
 *
 * The sheet is read from its stored Blob, never by fetching the blob address: the desktop app's
 * content policy refuses that fetch (connect-src has no blob:). A sheet that cannot be read is
 * reported as PET_OVERLAY_SHEET_UNREADABLE, both in the log and in the bot's pet settings.
 */
function useOverlaySheet(botId: string, pet: PetEntry | null, pinned: boolean): string | null {
  const url = pet?.spritesheetUrl ?? null;
  const slug = pet?.slug ?? null;
  const imported = pet !== null && "custom" in pet;
  const [read, setRead] = useState<{ slug: string; url: string; data: string } | null>(null);
  useEffect(() => {
    if (!pinned || !url || !slug || !imported) return;
    let cancelled = false;
    const blob = petSheetBlob(url);
    const reading = blob
      ? readAsDataUrl(blob)
      : Promise.reject(new Error("no stored picture for this address"));
    reading
      .then((data) => {
        if (cancelled) return data;
        setRead({ slug, url, data });
        usePetDesktopProblems.getState().clear(botId);
        return data;
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const reason = error instanceof Error ? error.message : String(error);
        console.warn(
          `[pet-overlay] ${PET_OVERLAY_SHEET_UNREADABLE}: the pet picture for bot ${botId} could not be read (${reason}); it stays beside the chat.`,
        );
        usePetDesktopProblems.getState().report(botId, PET_OVERLAY_SHEET_UNREADABLE);
      });
    return () => {
      cancelled = true;
    };
  }, [botId, pinned, url, slug, imported]);
  useEffect(() => {
    if (!pinned) usePetDesktopProblems.getState().clear(botId);
  }, [botId, pinned]);
  useEffect(() => () => usePetDesktopProblems.getState().clear(botId), [botId]);
  if (!imported) return url;
  if (!read) return null;
  // A newer picture of the same pet keeps the last one on screen until it is read.
  if (read.url === url || read.slug === slug) return read.data;
  return null;
}

/**
 * Keeps one bot's pop-out pet window in step with this window: opens it where it was last left,
 * sends it what to draw, and applies what it reports back (a drag, a resize, being closed).
 * Windows are addressed by bot id, so any number of bots can each have their own.
 *
 * Closing from here (unpinning, or this view going away) is not reported back as the person
 * closing it, so the saved pin survives leaving the page and returns with it.
 */
export function usePetOverlaySync(botId: string, pet: PetEntry | null, state: PetState): boolean {
  const bridge = getPetOverlayBridge();
  const pinned = usePetPrefsStore((s) => botId in s.pinned);
  const scale = usePetPrefsStore((s) => s.scale);
  const setPinned = usePetPrefsStore((s) => s.setPinned);
  const setScale = usePetPrefsStore((s) => s.setScale);
  const setPinnedBounds = usePetPrefsStore((s) => s.setPinnedBounds);
  const { line, burst } = usePetBeats(state);
  const askLine = usePetAskLine(botId);
  const shownLine = askLine ?? line;
  const size = Math.round(PET_BASE_SIZE * scale);
  const sheet = useOverlaySheet(botId, pet, pinned);
  const problem = usePetDesktopProblems((s) => botId in s.problems);
  // The window opens once there is a picture to draw, so it is never left open and empty.
  const wanted = Boolean(bridge && !bridge.isOverlayWindow && pet && pinned && sheet && !problem);

  const latest = useRef<OverlayState | null>(null);
  const opened = useRef(false);
  useEffect(() => {
    latest.current = sheet ? { spritesheetUrl: sheet, state, size, line: shownLine, burst } : null;
    if (opened.current && latest.current) bridge?.sendState({ ...latest.current, petId: botId });
  }, [bridge, botId, sheet, state, size, shownLine, burst]);

  useEffect(() => {
    if (!wanted || !bridge) return;
    let cancelled = false;
    const room = overlayWindowSize(Math.round(PET_BASE_SIZE * usePetPrefsStore.getState().scale));
    const prefs = usePetPrefsStore.getState();
    const saved = prefs.pinned[botId] ?? null;
    const slot = Math.max(0, Object.keys(prefs.pinned).indexOf(botId));
    const request = saved
      ? { bounds: resizeAnchoredAtFeet(saved, room), screen: true, petId: botId }
      : {
          bounds: {
            x: window.innerWidth - room.width - DEFAULT_MARGIN - slot * CASCADE_STEP,
            y: window.innerHeight - room.height - DEFAULT_MARGIN - slot * CASCADE_STEP,
            ...room,
          },
          screen: false,
          petId: botId,
        };
    const stop = bridge.onControl((payload) => {
      // Every pop-out reports through the same channel; each hook keeps to its own bot.
      const addressed = (payload as { petId?: unknown } | null)?.petId;
      if (addressed !== botId) return;
      const control = readOverlayControl(payload);
      if (!control) return;
      if (control.type === "ready") {
        if (latest.current) bridge.sendState({ ...latest.current, petId: botId });
      } else if (control.type === "ask") {
        // A click on the pet asks this Bot a question in Quick Ask, aimed at its existing chat.
        void getQuickAskBridge()
          ?.askBot?.(botId)
          .catch(() => undefined);
      } else if (control.type === "bounds") {
        setPinnedBounds(botId, control.bounds);
      } else if (control.type === "scale") {
        setScale(nextScaleFromWheel(usePetPrefsStore.getState().scale, -control.direction));
      } else {
        // The window went away on its own: the pet comes back into the app.
        opened.current = false;
        setPinned(botId, false);
      }
    });
    bridge
      .open(request)
      .then((result) => {
        if (cancelled) return result;
        opened.current = true;
        setPinnedBounds(botId, result.bounds);
        if (latest.current) bridge.sendState({ ...latest.current, petId: botId });
        return result;
      })
      .catch((error: unknown) => {
        // Another app window already shows this pet: it stays pinned there. Any other refusal
        // turns the switch back off so it does not claim a pet that is not on the desktop.
        if (!cancelled && !isPetInUse(error)) setPinned(botId, false);
      });
    return () => {
      cancelled = true;
      opened.current = false;
      stop();
      void bridge.close(botId).catch(() => undefined);
    };
  }, [wanted, bridge, botId, setPinnedBounds, setPinned, setScale]);

  return wanted;
}
