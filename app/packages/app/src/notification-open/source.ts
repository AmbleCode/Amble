// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export interface NotificationTap {
  id: string;
  data: Record<string, unknown> | undefined;
  /** The notification action button that was pressed; absent or the OS default for a plain tap. */
  actionIdentifier?: string;
  /** Inline reply text entered in a notification text-input action. */
  userText?: string;
}

export interface NotificationOpenSource {
  subscribe(onTap: (tap: NotificationTap) => void): () => void;
  takeLaunchTap(): Promise<NotificationTap | null>;
  acknowledge(tap: NotificationTap): void;
}

export { createNotificationOpenSource } from "./source.native";
