export { resolveQueueDelivery, sendHostQueuedRequest } from "./recovery";

/** Automatic retry delays after failed queued sends; the failure after the last one stops automatic retries. */
export const AUTOMATIC_RETRY_BACKOFF_MS = [5_000, 20_000, 60_000] as const;
interface AutomaticFailure {
  count: number;
  retryAt: number;
}

/** One send owns a host/conversation while preparing attachments and awaiting acceptance. */
export class QueueDispatchCoordinator {
  private hosts = new Map<string, Map<string, { deferredDrain: boolean }>>();
  private failedAutomatic = new Map<
    string,
    Map<string, WeakMap<object, WeakMap<object, AutomaticFailure>>>
  >();
  /** Bumped when a fence is lifted so an attempt begun on an earlier connection cannot re-fence. */
  private failureEpochs = new Map<string, number>();

  isAutomaticBlocked(
    serverId: string,
    agentId: string,
    client: object,
    item: object,
    now = Date.now(),
  ): boolean {
    const failure = this.failedAutomatic.get(serverId)?.get(agentId)?.get(client)?.get(item);
    return failure !== undefined && now < failure.retryAt;
  }

  /** Automatic sends already failed for this item on this client (0 when none). */
  automaticFailures(serverId: string, agentId: string, client: object, item: object): number {
    return this.failedAutomatic.get(serverId)?.get(agentId)?.get(client)?.get(item)?.count ?? 0;
  }

  /** An explicit Retry starts the item's backoff over. */
  forgetAutomaticFailure(serverId: string, agentId: string, client: object, item: object): void {
    this.failedAutomatic.get(serverId)?.get(agentId)?.get(client)?.delete(item);
  }

  /** Fence rejection before the composer restores the same item and sync observes it. */
  async submitAutomatic<T>(
    serverId: string,
    agentId: string,
    client: object,
    item: object,
    submit: () => Promise<T>,
  ): Promise<T> {
    const epoch = this.failureEpochs.get(serverId) ?? 0;
    let agents = this.failedAutomatic.get(serverId);
    if (!agents) this.failedAutomatic.set(serverId, (agents = new Map()));
    let clients = agents.get(agentId);
    if (!clients) agents.set(agentId, (clients = new WeakMap()));
    let failed = clients.get(client);
    if (!failed) clients.set(client, (failed = new WeakMap()));
    try {
      return await submit();
    } catch (error) {
      // A fence set after clearHost/clearAutomaticFailures belongs to a dead connection.
      if ((this.failureEpochs.get(serverId) ?? 0) === epoch) {
        const count = (failed.get(item)?.count ?? 0) + 1;
        const delay = AUTOMATIC_RETRY_BACKOFF_MS[count - 1];
        failed.set(item, { count, retryAt: delay === undefined ? Infinity : Date.now() + delay });
      }
      throw error;
    }
  }

  claim(serverId: string, agentId: string): (() => boolean) | null {
    let agents = this.hosts.get(serverId);
    if (!agents) {
      agents = new Map();
      this.hosts.set(serverId, agents);
    }
    if (agents.has(agentId)) return null;
    const claim = { deferredDrain: false };
    agents.set(agentId, claim);
    return () => {
      if (this.hosts.get(serverId)?.get(agentId) !== claim) return false;
      agents.delete(agentId);
      if (agents.size === 0) this.hosts.delete(serverId);
      return claim.deferredDrain;
    };
  }

  deferDrain(serverId: string, agentId: string): boolean {
    const claim = this.hosts.get(serverId)?.get(agentId);
    if (!claim) return false;
    claim.deferredDrain = true;
    return true;
  }

  /**
   * A reconnect gives a failed automatic send one more attempt: most failures on a remote
   * client are connection loss, and a fence that outlives the connection strands the item.
   */
  clearAutomaticFailures(serverId: string): void {
    this.failureEpochs.set(serverId, (this.failureEpochs.get(serverId) ?? 0) + 1);
    this.failedAutomatic.delete(serverId);
  }

  clearHost(serverId: string): void {
    this.hosts.delete(serverId);
    this.clearAutomaticFailures(serverId);
  }
}
