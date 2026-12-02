import { expect, it, vi } from "vitest";
import { e2eeDiagnosticReason } from "./e2ee-diagnostics.js";
import { createAmbleV2DaemonChannel, type Transport } from "./amble-v2-channel.js";
import { arrayBufferToBase64 } from "./base64.js";
import { decodeRecord } from "./amble-v2-record.js";
import {
  deriveSharedKey,
  encrypt,
  generateKeyPair,
  exportPublicKey,
  randomSessionBytes,
} from "./crypto.js";

it("distinguishes authenticated bad headers from failed authentication without changing messages", () => {
  const a = generateKeyPair();
  const b = generateKeyPair();
  const key = deriveSharedKey(a.secretKey, b.publicKey);
  expect(() => decodeRecord(key, encrypt(key, new Uint8Array(44).buffer))).toThrow(
    "E2EE_PROTOCOL_ERROR",
  );
  try {
    decodeRecord(key, encrypt(key, new Uint8Array(44).buffer));
  } catch (error) {
    expect((error as Error).message).toBe("E2EE_PROTOCOL_ERROR");
    expect(e2eeDiagnosticReason(error)).toBe("malformed_frame");
  }
  expect(() => decodeRecord(key, new ArrayBuffer(30))).toThrow("Decryption failed");
  try {
    decodeRecord(key, new ArrayBuffer(30));
  } catch (error) {
    expect(e2eeDiagnosticReason(error)).toBe("decrypt_auth_failure");
  }
});

function handshakeReason(failure: "close" | "malformed" | "version") {
  if (failure === "close") return "closed_during_handshake";
  if (failure === "version") return "version_mismatch";
  return "malformed_frame";
}

it.each(["close", "malformed", "version"] as const)(
  "preserves handshake wire closure for %s",
  async (failure) => {
    const close = vi.fn();
    const transport: Transport = {
      send: vi.fn(),
      close,
      onmessage: null,
      onclose: null,
      onerror: null,
    };
    const pending = createAmbleV2DaemonChannel(transport, generateKeyPair());
    const reason = handshakeReason(failure);
    const code = failure === "version" ? "E2EE_UPDATE_REQUIRED" : "E2EE_PROTOCOL_ERROR";
    const rejected = expect(pending).rejects.toMatchObject({ message: code, e2eeReason: reason });
    if (failure === "close") transport.onclose?.(1006, "");
    else
      await transport.onmessage?.({
        data: failure === "version" ? '{"type":"e2ee_hello","version":1}' : "{broken",
        isBinary: false,
      });
    await rejected;
    expect(close).toHaveBeenCalledWith(failure === "version" ? 4004 : 4001, code);
  },
);

it.each(["wrong_direction", "transport_close"] as const)(
  "separates local protocol failure from %s after hello",
  async (failure) => {
    const send = vi.fn();
    const transport: Transport = {
      send,
      close: vi.fn(),
      onmessage: null,
      onclose: null,
      onerror: null,
    };
    const pending = createAmbleV2DaemonChannel(transport, generateKeyPair());
    const rejected = expect(pending).rejects.toMatchObject({
      message: "E2EE_PROTOCOL_ERROR",
      e2eeReason: failure === "wrong_direction" ? "protocol_error" : "closed_during_handshake",
    });
    await transport.onmessage?.({
      data: JSON.stringify({
        type: "e2ee_hello",
        version: 2,
        key: exportPublicKey(generateKeyPair().publicKey),
        nonce: arrayBufferToBase64(randomSessionBytes().buffer as ArrayBuffer),
      }),
      isBinary: false,
    });
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    if (failure === "wrong_direction")
      await transport.onmessage?.({ data: send.mock.calls[0]![0], isBinary: false });
    else transport.onclose?.(1006, "E2EE_PROTOCOL_ERROR");
    await rejected;
  },
);
