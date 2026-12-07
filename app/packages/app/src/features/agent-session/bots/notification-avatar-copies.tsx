// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit):
// ProfileAppearanceStore leaves a still copy of each profile photo in the app group whenever it
// writes one, plus a launch pass (commit e435d2d654b0d33a74fe8634b279ed433b536162). Modified by
// Amble: a Bot's picture is what its mascot draws on this device, so the copy follows the mascot.
import { useEffect, useMemo } from "react";
import {
  notificationAvatarsSupported,
  pruneNotificationAvatars,
  storeNotificationAvatar,
  type NotificationPictureSource,
} from "@/features/navigation/notification-avatars";
import { mascotAssetForIdentity } from "./mascot-characters";
import type { Dot } from "./model";
import { useBotLookSource } from "./pets";

type BotLookSource = ReturnType<typeof useBotLookSource>;

/**
 * What a Bot's notification picture is drawn from. A character and a pet sheet held by the person's
 * own computers or this device give a picture; a catalog pet (drawn from a public pet site) and an
 * orb (drawn in code) give none, and those notifications keep the app icon.
 */
export function notificationPictureSource(
  botId: string,
  source: BotLookSource,
): NotificationPictureSource {
  if (source.kind === "character") {
    return { kind: "asset", module: mascotAssetForIdentity(botId, source.choice) };
  }
  if (source.kind === "sheet") return { kind: "sheet", uri: source.pet.spritesheetUrl };
  return { kind: "none" };
}

function pictureKey(source: NotificationPictureSource): string {
  if (source.kind === "sheet") return `sheet:${source.uri}`;
  if (source.kind === "asset") return `asset:${JSON.stringify(source.module)}`;
  return "none";
}

// One write at a time, in order, so a quick change of mascot never leaves the older picture.
let queue: Promise<unknown> = Promise.resolve();
function enqueue(task: () => Promise<unknown>): void {
  queue = queue.then(task).catch(() => undefined);
}

function BotNotificationAvatar({ id, mascot }: { id: string; mascot: string | undefined }) {
  const look = useBotLookSource(id, mascot);
  const source = useMemo(() => notificationPictureSource(id, look), [id, look]);
  const key = pictureKey(source);
  useEffect(() => {
    enqueue(() => storeNotificationAvatar(id, source));
    // `key` names the picture; `source` changes identity on every look read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, key]);
  return null;
}

/**
 * Keeps a still copy of every Bot's picture where this device's notifications read it, so a push
 * from a Bot shows the Bot's face. Renders nothing. Copies of removed Bots are deleted once the Bots
 * document has loaded.
 */
export function NotificationAvatarCopies({
  dots,
  ready,
}: {
  dots: readonly Pick<Dot, "id" | "mascot">[];
  ready: boolean;
}) {
  const supported = useMemo(() => notificationAvatarsSupported(), []);
  const ids = dots.map((dot) => dot.id).join("\n");
  useEffect(() => {
    if (!supported || !ready) return;
    const keep = ids ? ids.split("\n") : [];
    enqueue(async () => pruneNotificationAvatars(keep));
  }, [supported, ready, ids]);
  if (!supported) return null;
  return (
    <>
      {dots.map((dot) => (
        <BotNotificationAvatar key={dot.id} id={dot.id} mascot={dot.mascot} />
      ))}
    </>
  );
}
