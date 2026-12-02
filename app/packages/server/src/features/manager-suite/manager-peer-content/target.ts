import {
  ManagerPeerPayloadSchema,
  MANAGER_PEER_OUTPUT_SNAPSHOT_BYTES,
} from "@getpaseo/protocol/manager-peer";
import type { ManagerDeliverable } from "@getpaseo/protocol/manager";
import {
  managerPeerDigest,
  ManagerPeerError,
  type ManagerPeerGrant,
  type ManagerPeerAuthority,
} from "../manager-peer/index.js";
import {
  assertFile,
  ContentLifetime,
  current,
  guard,
  invalid,
  selectedDeliverable,
  stale,
} from "./common.js";
import type {
  ManagerPeerContentAuthority,
  ManagerPeerContentOptions,
  ManagerPeerContentPorts,
  ManagerPeerContentRead,
  ManagerPeerOutputBytesPayload,
} from "./contracts.js";

export function createManagerPeerContent<Authority extends ManagerPeerContentAuthority>(
  ports: ManagerPeerContentPorts<Authority>,
) {
  const lifetime = new ContentLifetime();
  async function readChunk(
    grant: ManagerPeerGrant,
    input: ManagerPeerOutputBytesPayload,
    authority: Authority,
    peer: ManagerPeerAuthority,
    options: ManagerPeerContentOptions = {},
  ): Promise<ManagerPeerContentRead> {
    return lifetime.run([options.signal, authority.signal], async (signal) => {
      const assert = () => {
        lifetime.assertOpen();
        current(signal, authority, peer);
        if (
          grant.state !== "active" ||
          managerPeerDigest(grant.binding) !== managerPeerDigest(peer.grant.binding)
        )
          throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      };
      assert();
      const parsed = ManagerPeerPayloadSchema.safeParse(input);
      if (!parsed.success || parsed.data.operation !== "outputBytes") invalid();
      const payload = parsed.data;
      if (typeof ports.assertDeliverableCurrent !== "function")
        throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
      const outputs = await ports.lookup(grant, authority);
      assert();
      if (
        !Array.isArray(outputs) ||
        outputs.length > 100 ||
        new Set(outputs.map((output) => output.id)).size !== outputs.length
      )
        stale();
      const value = outputs.find((output) => output.id === payload.deliverableId);
      if (!value) throw new ManagerPeerError("MANAGER_PEER_ACCESS_DENIED");
      const deliverable = selectedDeliverable(grant.binding, value);
      assertApprovedPath(grant, deliverable);
      const assertDescriptor = () => {
        assert();
        ports.assertDeliverableCurrent(grant, deliverable, authority);
        assert();
      };
      assertDescriptor();
      const file = await ports.readFile(
        deliverable,
        authority,
        MANAGER_PEER_OUTPUT_SNAPSHOT_BYTES,
        { signal },
      );
      assertDescriptor();
      assertFile(deliverable, file);
      if (payload.offset > file.bytes.length) invalid();
      const bytes = file.bytes.subarray(payload.offset, payload.offset + payload.maxBytes);
      const evidence = Object.freeze({
        kind: "bytes" as const,
        deliverableId: deliverable.id,
        revision: deliverable.revision,
        digest: deliverable.digest,
        totalBytes: file.bytes.length,
        offset: payload.offset,
        bytesBase64: Buffer.from(bytes).toString("base64"),
        availability: "available" as const,
        eof: payload.offset + bytes.length === file.bytes.length,
      });
      const assertCurrent = guard(() => {
        assertDescriptor();
        assertFile(
          deliverable,
          ports.snapshotFile(deliverable, authority, MANAGER_PEER_OUTPUT_SNAPSHOT_BYTES),
        );
        assertDescriptor();
      });
      assertCurrent();
      return { evidence, assertCurrent };
    });
  }
  return { readChunk, close: () => lifetime.close(), settled: () => lifetime.settled() };
}
function assertApprovedPath(grant: ManagerPeerGrant, output: ManagerDeliverable): void {
  const selected = grant.enrollment.task.proposal;
  const same = (value: { hostId: string; projectId: string; workspaceId: string }) =>
    value.hostId === output.hostId &&
    value.projectId === output.projectId &&
    value.workspaceId === output.workspaceId;
  if (
    !(same(selected.output) && selected.output.path === output.path) &&
    !selected.steps.some((step) => same(step) && step.expectedOutputs.includes(output.path))
  )
    stale();
}
