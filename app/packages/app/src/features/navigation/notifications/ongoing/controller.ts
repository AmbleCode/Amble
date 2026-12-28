import {
  buildOngoingChatsNotification,
  type OngoingChatsNotification,
  type RunningChatTarget,
} from "./model";

export interface OngoingChatsControllerDeps {
  readChats: () => readonly RunningChatTarget[];
  ensureChannel: () => Promise<void>;
  show: (notification: OngoingChatsNotification) => Promise<void>;
  dismiss: () => Promise<void>;
  onError: (error: unknown) => void;
}

/**
 * Serializes updates to the single Android ongoing "chats running" notification so streaming
 * changes cannot race show and dismiss or repost identical text.
 */
export function createOngoingChatsController(deps: OngoingChatsControllerDeps) {
  let disposed = false;
  let channelReady = false;
  let shownSignature: string | null = null;
  let queue: Promise<void> = Promise.resolve();

  const enqueue = (work: () => Promise<void>) => {
    queue = queue.then(work).catch((error) => {
      if (!disposed) deps.onError(error);
    });
    return queue;
  };

  const applyNow = async () => {
    if (disposed) return;
    const next = buildOngoingChatsNotification(deps.readChats());
    if (!next) {
      if (shownSignature === null) return;
      await deps.dismiss();
      shownSignature = null;
      return;
    }
    if (next.signature === shownSignature) return;
    if (!channelReady) {
      await deps.ensureChannel();
      channelReady = true;
    }
    if (disposed) return;
    await deps.show(next);
    shownSignature = next.signature;
  };

  return {
    sync() {
      if (disposed) return;
      void enqueue(applyNow);
    },
    async flush() {
      await enqueue(applyNow);
    },
    dispose() {
      disposed = true;
      if (shownSignature !== null) {
        shownSignature = null;
        void deps.dismiss().catch(() => {});
      }
    },
  };
}
