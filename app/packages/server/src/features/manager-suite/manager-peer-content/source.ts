import {
  ManagerPeerBindingSchema,
  ManagerPeerResultSchema,
  MANAGER_PEER_OUTPUT_CHUNK_BYTES,
  MANAGER_PEER_RESULT_BYTES,
  type ManagerPeerBinding,
} from "@getpaseo/protocol/manager-peer";
import type { ManagerDeliverable } from "@getpaseo/protocol/manager";
import { managerPeerDigest } from "../manager-peer/index.js";
import {
  assertFile,
  byteDigest,
  ContentLifetime,
  current,
  guard,
  invalid,
  selectedDeliverable,
  stale,
  unavailable,
} from "./common.js";
import type {
  ManagerPeerByteEvidence,
  ManagerPeerOutputBytesPayload,
  ManagerPeerOutputReadOptions,
  ManagerPeerOutputReaderPorts,
  ManagerPeerOutputSnapshot,
} from "./contracts.js";

export function createManagerPeerOutputReader(ports: ManagerPeerOutputReaderPorts) {
  const lifetime = new ContentLifetime();
  async function read(
    input: ManagerPeerBinding,
    value: ManagerDeliverable,
    options: ManagerPeerOutputReadOptions,
  ): Promise<ManagerPeerOutputSnapshot> {
    return lifetime.run([options.signal], async (signal) => {
      const parsed = ManagerPeerBindingSchema.safeParse(input);
      if (!parsed.success || !options.requestId || options.requestId.length > 256) invalid();
      const binding = Object.freeze(parsed.data);
      const assert = () => {
        lifetime.assertOpen();
        current(signal, { assertCurrent: () => ports.assertBindingCurrent(binding) });
      };
      assert();
      const output = selectedDeliverable(binding, value);
      const bytes = new Uint8Array(output.sizeBytes);
      const receive = async (offset: number, maxBytes: number) => {
        assert();
        const payload: ManagerPeerOutputBytesPayload = {
          operation: "outputBytes",
          deliverableId: output.id,
          offset,
          maxBytes,
        };
        const requestId = `manager-peer-bytes:${managerPeerDigest({ requestId: options.requestId, binding, output, payload })}`;
        const received = await ports.request(binding, requestId, payload, { signal });
        assert();
        if (typeof received?.assertCurrent !== "function") unavailable();
        received.assertCurrent();
        const chunk = validateResult(received.result, binding, requestId, output, payload);
        received.assertCurrent();
        assert();
        return {
          chunk,
          assertCurrent: () => received.assertCurrent(),
          assertObservationCurrent: received.assertObservationCurrent
            ? () => received.assertObservationCurrent!()
            : undefined,
        };
      };
      let offset = 0;
      do {
        const received = await receive(offset, MANAGER_PEER_OUTPUT_CHUNK_BYTES);
        bytes.set(received.chunk, offset);
        offset += received.chunk.length;
      } while (offset < bytes.length);
      if (byteDigest(bytes) !== output.digest) stale();
      // Fresh EOF request rereads the entire owning snapshot after all preceding chunks.
      const terminal = await receive(bytes.length, 1);
      if (terminal.chunk.length) stale();
      const assertCurrent = guard(() => {
        assert();
        terminal.assertCurrent();
        assertFile(output, { bytes, revision: output.revision });
        assert();
      });
      assertCurrent();
      const snapshot = { bytes, revision: output.revision, assertCurrent };
      if (ports.captureObservation && terminal.assertObservationCurrent) {
        const native = terminal.assertObservationCurrent;
        ports.captureObservation(
          snapshot,
          guard(() => {
            lifetime.assertOpen();
            current(signal, { assertCurrent: native });
            assertFile(output, snapshot);
            current(signal, { assertCurrent: native });
          }),
        );
      }
      return snapshot;
    });
  }
  return { read, close: () => lifetime.close(), settled: () => lifetime.settled() };
}
function validateResult(
  value: unknown,
  binding: ManagerPeerBinding,
  requestId: string,
  output: ManagerDeliverable,
  payload: ManagerPeerOutputBytesPayload,
): Uint8Array {
  if (Buffer.byteLength(JSON.stringify(value), "utf8") > MANAGER_PEER_RESULT_BYTES) invalid();
  const parsed = ManagerPeerResultSchema.safeParse(value);
  if (!parsed.success) invalid();
  const result = parsed.data;
  if (
    result.grantId !== binding.grantId ||
    result.generation !== binding.generation ||
    result.requestId !== requestId ||
    result.targetTaskId !== binding.targetTaskId ||
    result.operation !== "outputBytes"
  )
    stale();
  if (result.state !== "completed" || result.evidence?.kind !== "bytes") unavailable();
  return validateChunk(result.evidence, output, payload);
}
function validateChunk(
  evidence: ManagerPeerByteEvidence,
  output: ManagerDeliverable,
  payload: ManagerPeerOutputBytesPayload,
): Uint8Array {
  if (evidence.availability !== "available") unavailable();
  const bytes = Buffer.from(evidence.bytesBase64, "base64");
  if (
    evidence.deliverableId !== output.id ||
    evidence.revision !== output.revision ||
    evidence.digest !== output.digest ||
    evidence.totalBytes !== output.sizeBytes ||
    evidence.offset !== payload.offset ||
    bytes.length > payload.maxBytes ||
    evidence.bytesBase64 !== bytes.toString("base64")
  )
    stale();
  const end = payload.offset + bytes.length;
  if (
    end > output.sizeBytes ||
    evidence.eof !== (end === output.sizeBytes) ||
    (!bytes.length && !evidence.eof)
  )
    stale();
  return bytes;
}
