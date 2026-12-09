import { randomUUID } from "node:crypto";
import {
  openPinnedEncryptedChannel,
  openEncryptedRelayChannel,
} from "@getpaseo/client/owner-transport-node";
import { openDiscoveredOwnerChannel } from "@getpaseo/client/internal/owner-routing";
import type { OwnerConnectionOffer } from "@getpaseo/protocol/owner-lan";
import { requireOwnerLanEndpoint } from "@getpaseo/protocol/owner-lan";
import type {
  ManagerPeerPayload,
  ManagerPeerProof,
  ManagerPeerChallenge,
  ManagerPeerBinding,
} from "@getpaseo/protocol/manager-peer";
import { managerPeerDigest, ManagerPeerError } from "../manager-peer/index.js";
import {
  createManagerPeerClient,
  type ManagerPeerChannel,
} from "../manager-peer-transport/index.js";
import { ManagerPeerLinksStore, type ManagerPeerLink } from "./links-store.js";
import type { ManagerPeerExecutionRef } from "@getpaseo/protocol/manager-peer-execution-ref";

export interface ManagerPeerConnectionPorts {
  links: ManagerPeerLinksStore;
  prove(challenge: ManagerPeerChallenge): Promise<ManagerPeerProof>;
  assertTaskCurrent(binding: ManagerPeerBinding): void;
  currentExecution?(
    binding: ManagerPeerBinding,
  ): Promise<{ execution: ManagerPeerExecutionRef; assertCurrent(): void }>;
  open?(link: ManagerPeerLink, signal: AbortSignal): Promise<ManagerPeerChannel>;
  changed(binding: ManagerPeerBinding): void;
}
async function openLink(link: ManagerPeerLink, signal: AbortSignal): Promise<ManagerPeerChannel> {
  const open = (offer: OwnerConnectionOffer, current?: AbortSignal) => {
    if (
      offer.serverId !== link.binding.targetHostId ||
      offer.daemonPublicKeyB64 !== link.binding.targetPin
    )
      throw new ManagerPeerError("MANAGER_PEER_PROOF_INVALID");
    if (!("kind" in offer)) return openEncryptedRelayChannel(offer, current);
    requireOwnerLanEndpoint(offer);
    const endpoint = offer.endpoint;
    return openPinnedEncryptedChannel(
      offer,
      `ws://${endpoint.address.includes(":") ? `[${endpoint.address}]` : endpoint.address}:${endpoint.port}`,
      current,
    );
  };
  return openDiscoveredOwnerChannel(link.route, open, async () => [], signal);
}
/** Separate proof heartbeats preserve a five-second issuer lease during a bounded content read. */
export function createManagerPeerConnections(ports: ManagerPeerConnectionPorts) {
  type Client = ReturnType<typeof createManagerPeerClient>;
  type Execution = Awaited<ReturnType<NonNullable<ManagerPeerConnectionPorts["currentExecution"]>>>;
  interface Connection {
    link: ManagerPeerLink;
    controller: AbortController;
    client: Client;
    heartbeat: Client;
    expiresAt: number;
    timer: ReturnType<typeof setTimeout>;
    epoch: number;
    execution?: Execution;
  }
  const connections = new Map<string, Connection>();
  const opening = new Map<string, Promise<Connection>>();
  const openingControllers = new Map<
    string,
    {
      link: ManagerPeerLink;
      controller: AbortController;
      channels: ManagerPeerChannel[];
      execution?: Execution;
    }
  >();
  // Short-lived lanes that carry one read of finished content when no lease-bearing lane exists.
  const finishedLanes = new Set<{ link: ManagerPeerLink; controller: AbortController }>();
  let closed = false;
  const currentLink = (link: ManagerPeerLink) => {
    if (closed || link.state !== "active") throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    const current = ports.links.get(link.binding.grantId);
    if (
      !current ||
      current.state !== "active" ||
      managerPeerDigest(current) !== managerPeerDigest(link)
    )
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    ports.assertTaskCurrent(link.binding);
  };
  function retire(id: string, owner?: AbortController) {
    const pending = openingControllers.get(id);
    const value = connections.get(id);
    if (owner && pending?.controller !== owner && value?.controller !== owner) return;
    if (pending && (!owner || pending.controller === owner)) {
      openingControllers.delete(id);
      pending.controller.abort();
      for (const channel of pending.channels) channel.close();
    }
    if (!value || (owner && value.controller !== owner)) return;
    connections.delete(id);
    clearTimeout(value.timer);
    value.controller.abort();
    value.client.close();
    value.heartbeat.close();
    value.epoch++;
    ports.changed(value.link.binding);
  }
  async function refreshExecution(value: Connection): Promise<void> {
    try {
      value.execution?.assertCurrent();
    } catch (error) {
      if (!ports.currentExecution) throw error;
      const execution = await ports.currentExecution(value.link.binding);
      currentLink(value.link);
      execution?.assertCurrent();
      if (
        managerPeerDigest(execution?.execution ?? null) !==
        managerPeerDigest(value.execution?.execution ?? null)
      )
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
      value.execution = execution;
    }
  }
  async function renew(value: Connection) {
    currentLink(value.link);
    // The execution capture is a cached observation with its own freshness window. A long
    // content read can outlive it while the channel lease is still renewable; refresh the
    // capture rather than retiring a lane whose proof is current.
    await refreshExecution(value);
    const startedAt = Date.now();
    const result = await value.heartbeat.request(`lease:${randomUUID()}`, {
      operation: "issuerLease",
    });
    currentLink(value.link);
    await refreshExecution(value);
    if (
      connections.get(value.link.binding.grantId) !== value ||
      result.evidence?.kind !== "issuerLease" ||
      Date.now() < startedAt ||
      Date.now() >= startedAt + 5000
    )
      throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
    // Peer wall clocks may differ. The whole proof round trip consumes our conservative lease.
    value.expiresAt = startedAt + 5000;
    value.timer = setTimeout(() => {
      void renew(value).catch(() => retire(value.link.binding.grantId, value.controller));
    }, 1500);
    value.timer.unref();
  }
  function executionRefresher(link: ManagerPeerLink, execution?: Execution) {
    return (
      execution &&
      (async () => {
        execution.assertCurrent();
        const latest = await ports.currentExecution!(link.binding);
        currentLink(link);
        execution.assertCurrent();
        latest.assertCurrent();
        if (managerPeerDigest(latest.execution) !== managerPeerDigest(execution.execution))
          throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
        return latest;
      })
    );
  }
  async function connect(link: ManagerPeerLink): Promise<Connection> {
    currentLink(link);
    const execution = await ports.currentExecution?.(link.binding);
    currentLink(link);
    execution?.assertCurrent();
    const existing = connections.get(link.binding.grantId);
    // A task can move to a terminal state while the pooled connection still holds the execution
    // capture taken earlier. Such a capture can no longer assert currency, so open a fresh one.
    let capturedCurrent = true;
    try {
      existing?.execution?.assertCurrent();
    } catch {
      capturedCurrent = false;
    }
    if (
      existing &&
      capturedCurrent &&
      existing.expiresAt > Date.now() &&
      managerPeerDigest(existing.execution?.execution ?? null) ===
        managerPeerDigest(execution?.execution ?? null)
    )
      return existing;
    const pending = opening.get(link.binding.grantId);
    if (
      pending &&
      managerPeerDigest(
        openingControllers.get(link.binding.grantId)?.execution?.execution ?? null,
      ) === managerPeerDigest(execution?.execution ?? null)
    )
      return pending;
    if (pending) opening.delete(link.binding.grantId);
    const operation = (async () => {
      retire(link.binding.grantId);
      const controller = new AbortController();
      let data: ManagerPeerChannel | undefined;
      let heartbeatChannel: ManagerPeerChannel | undefined;
      const owned = { link, controller, channels: [] as ManagerPeerChannel[], execution };
      openingControllers.set(link.binding.grantId, owned);
      const assertOpeningCurrent = () => {
        controller.signal.throwIfAborted();
        currentLink(link);
        execution?.assertCurrent();
        if (openingControllers.get(link.binding.grantId) !== owned)
          throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
      };
      try {
        const open = ports.open ?? openLink;
        data = await open(link, controller.signal);
        owned.channels.push(data);
        assertOpeningCurrent();
        heartbeatChannel = await open(link, controller.signal);
        owned.channels.push(heartbeatChannel);
        assertOpeningCurrent();
        const native = () => currentLink(link);
        const currentExecution = executionRefresher(link, execution);
        const client = createManagerPeerClient({
          channel: data,
          binding: link.binding,
          prove: ports.prove,
          assertCurrent: native,
          currentExecution,
        });
        const heartbeat = createManagerPeerClient({
          channel: heartbeatChannel,
          binding: link.binding,
          prove: ports.prove,
          assertCurrent: native,
          currentExecution,
        });
        const value: Connection = {
          link,
          controller,
          client,
          heartbeat,
          expiresAt: 0,
          timer: setTimeout(() => {}, 0),
          epoch: 0,
          execution,
        };
        clearTimeout(value.timer);
        connections.set(link.binding.grantId, value);
        data.closed(() => retire(link.binding.grantId, controller));
        heartbeatChannel.closed(() => retire(link.binding.grantId, controller));
        await renew(value);
        openingControllers.delete(link.binding.grantId);
        return value;
      } catch (error) {
        controller.abort();
        data?.close();
        heartbeatChannel?.close();
        retire(link.binding.grantId, controller);
        throw error;
      }
    })();
    opening.set(link.binding.grantId, operation);
    try {
      return await operation;
    } finally {
      if (opening.get(link.binding.grantId) === operation) opening.delete(link.binding.grantId);
    }
  }
  const off = ports.links.subscribe(() => {
    for (const value of [...connections.values(), ...openingControllers.values()]) {
      try {
        currentLink(value.link);
      } catch {
        retire(value.link.binding.grantId, value.controller);
      }
    }
    for (const lane of finishedLanes) {
      try {
        currentLink(lane.link);
      } catch {
        lane.controller.abort();
      }
    }
  });
  function captured(value: Connection) {
    const epoch = value.epoch;
    return () => {
      currentLink(value.link);
      value.execution?.assertCurrent();
      if (
        value.epoch !== epoch ||
        connections.get(value.link.binding.grantId) !== value ||
        value.expiresAt <= Date.now()
      )
        throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
    };
  }
  // Source metadata phase is verified separately by its real adaptation owner.
  // This component retains the exact original connection and bounded issuer lease.
  function capturedObservation(value: Connection) {
    const epoch = value.epoch;
    return () => {
      currentLink(value.link);
      if (
        value.epoch !== epoch ||
        connections.get(value.link.binding.grantId) !== value ||
        value.expiresAt <= Date.now()
      )
        throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
    };
  }
  /**
   * A response for finished, digest-bound content stays current while the link and its source
   * task are current. The five-second lane lease is dispatch liveness; it does not age out bytes
   * whose recorded revision and digest the caller verifies.
   */
  function finishedCurrent(link: ManagerPeerLink) {
    return () => currentLink(link);
  }
  const isLeaseLapse = (error: unknown) =>
    (error instanceof ManagerPeerError
      ? error.code
      : error instanceof Error
        ? error.message
        : undefined) === "MANAGER_PEER_EXPIRED";
  async function requestFinishedOnLane(
    link: ManagerPeerLink,
    requestId: string,
    payload: ManagerPeerPayload,
  ) {
    currentLink(link);
    const execution = await ports.currentExecution?.(link.binding);
    currentLink(link);
    execution?.assertCurrent();
    const controller = new AbortController();
    const lane = { link, controller };
    finishedLanes.add(lane);
    let channel: ManagerPeerChannel | undefined;
    try {
      channel = await (ports.open ?? openLink)(link, controller.signal);
      controller.signal.throwIfAborted();
      const client = createManagerPeerClient({
        channel,
        binding: link.binding,
        prove: ports.prove,
        assertCurrent: () => currentLink(link),
        currentExecution: executionRefresher(link, execution),
      });
      return await client.requestPrivate(requestId, payload);
    } finally {
      finishedLanes.delete(lane);
      controller.abort();
      channel?.close();
    }
  }
  async function requestFinished(
    link: ManagerPeerLink,
    requestId: string,
    payload: ManagerPeerPayload,
  ) {
    const assertCurrent = finishedCurrent(link);
    let value: Connection | undefined;
    try {
      value = await connect(link);
    } catch (error) {
      // Only a lapse of the lane lease falls through; revocation and denial stay denials.
      if (!isLeaseLapse(error)) throw error;
      assertCurrent();
    }
    let response;
    if (value) {
      try {
        response = await value.client.requestPrivate(requestId, payload);
      } catch (error) {
        // The pooled lane was retired under the read (for example by a lapsed lease).
        if (!value.controller.signal.aborted) throw error;
        assertCurrent();
      }
    }
    response ??= await requestFinishedOnLane(link, requestId, payload);
    assertCurrent();
    return { ...response, assertCurrent, assertObservationCurrent: assertCurrent };
  }
  return {
    async request(link: ManagerPeerLink, requestId: string, payload: ManagerPeerPayload) {
      if (payload.operation === "outputBytes") return requestFinished(link, requestId, payload);
      const value = await connect(link);
      const assertCurrent = captured(value);
      assertCurrent();
      const response = await value.client.requestPrivate(requestId, payload);
      assertCurrent();
      return { ...response, assertCurrent, assertObservationCurrent: capturedObservation(value) };
    },
    async review(
      link: ManagerPeerLink,
      requestId: string,
      payload: Extract<ManagerPeerPayload, { operation: "acceptReview" | "resumeReview" }>,
      packet: unknown,
    ) {
      const value = await connect(link);
      const assertCurrent = captured(value);
      assertCurrent();
      const result = await value.client.requestReview(requestId, payload, packet);
      assertCurrent();
      return { result, assertCurrent, assertObservationCurrent: capturedObservation(value) };
    },
    async execution(
      link: ManagerPeerLink,
      requestId: string,
      payload: ManagerPeerPayload,
      packet: unknown,
    ) {
      const value = await connect(link);
      const assertCurrent = captured(value);
      assertCurrent();
      const response = await value.client.requestExecution(requestId, payload, packet);
      assertCurrent();
      return { ...response, assertCurrent, assertObservationCurrent: capturedObservation(value) };
    },
    assertCurrent(binding: ManagerPeerBinding) {
      const value = connections.get(binding.grantId);
      if (!value) throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
      captured(value)();
    },
    close() {
      if (closed) return;
      closed = true;
      off();
      for (const id of new Set([...connections.keys(), ...openingControllers.keys()])) retire(id);
      for (const lane of finishedLanes) lane.controller.abort();
    },
  };
}
