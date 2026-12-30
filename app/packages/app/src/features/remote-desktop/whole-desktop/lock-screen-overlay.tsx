import type { ElevatedScreenPicture } from "@getpaseo/protocol/desktop-elevated-screen";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";

/** Only desktop viewers hold an elevated device key; phones show the locked message instead. */
export function LockScreenOverlay(_props: {
  picture: ElevatedScreenPicture | null;
  label: string;
  send(event: StreamInputEvent): void;
}): null {
  return null;
}
