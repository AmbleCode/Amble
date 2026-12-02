export type NotificationDelivery = "delivered" | "deferred" | "discarded";

interface PendingNotification {
  deliver: () => Promise<NotificationDelivery>;
  resolve: () => void;
  reject: (error: unknown) => void;
}

interface RecipientQueue {
  items: PendingNotification[];
  unsubscribe: () => void;
  running: boolean;
  changed: boolean;
}

/** Pending notifications follow runtime state; no timer retries or turn replacement. */
export class SystemNotificationQueue {
  private readonly recipients = new Map<string, RecipientQueue>();
  private disposed = false;

  constructor(private readonly subscribe: (agentId: string, changed: () => void) => () => void) {}

  enqueue(agentId: string, deliver: () => Promise<NotificationDelivery>): Promise<void> {
    if (this.disposed) return Promise.resolve();
    let queue = this.recipients.get(agentId);
    if (!queue) {
      queue = { items: [], unsubscribe: () => {}, running: false, changed: false };
      this.recipients.set(agentId, queue);
      const recipient = queue;
      queue.unsubscribe = this.subscribe(agentId, () => this.changed(agentId, recipient));
    }
    const recipient = queue;
    const result = new Promise<void>((resolve, reject) => {
      recipient.items.push({ deliver, resolve, reject });
    });
    this.changed(agentId, recipient);
    return result;
  }

  dispose(): void {
    this.disposed = true;
    for (const queue of this.recipients.values()) {
      queue.unsubscribe();
      for (const item of queue.items) item.resolve();
      queue.items.length = 0;
    }
    this.recipients.clear();
  }

  hasPending(agentId: string): boolean {
    return (this.recipients.get(agentId)?.items.length ?? 0) > 0;
  }

  wake(agentId: string): void {
    const queue = this.recipients.get(agentId);
    if (queue) this.changed(agentId, queue);
  }

  private changed(agentId: string, queue: RecipientQueue): void {
    if (this.disposed || this.recipients.get(agentId) !== queue) return;
    queue.changed = true;
    if (!queue.running) void this.drain(agentId, queue);
  }

  private async drain(agentId: string, queue: RecipientQueue): Promise<void> {
    queue.running = true;
    try {
      while (!this.disposed && queue.changed && queue.items.length > 0) {
        queue.changed = false;
        while (!this.disposed && queue.items.length > 0) {
          if (!(await this.deliverNext(queue))) break;
        }
      }
    } finally {
      queue.running = false;
      if (queue.items.length === 0 && this.recipients.get(agentId) === queue) {
        queue.unsubscribe();
        this.recipients.delete(agentId);
      }
    }
  }

  private async deliverNext(queue: RecipientQueue): Promise<boolean> {
    const item = queue.items[0];
    try {
      const result = await item.deliver();
      if (this.disposed || result === "deferred") return false;
      queue.items.shift();
      item.resolve();
    } catch (error) {
      if (this.disposed) return false;
      queue.items.shift();
      item.reject(error);
    }
    return true;
  }
}
