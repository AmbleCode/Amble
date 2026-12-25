/** Direct-only authenticated records add socket freshness and replay rejection to E2EE. */
export const PREVIEW_DIRECT_CHALLENGE = "amble.preview.direct.challenge";
export const PREVIEW_DIRECT_PROOF = "amble.preview.direct.proof";
export const PREVIEW_DIRECT_ACCEPTED = "amble.preview.direct.accepted";
const HEADER = 39;
const MAX_PAYLOAD = 65536;
export class PreviewDirectFrames {
  private readonly nonce: Uint8Array;
  private sent = 0;
  private received = 0;
  constructor(
    nonce: string,
    private readonly side: "client" | "server",
  ) {
    if (!/^[a-f0-9]{64}$/.test(nonce)) throw new Error("PREVIEW_ACCESS_DENIED");
    this.nonce = Uint8Array.from(nonce.match(/../g)!, (byte) => Number.parseInt(byte, 16));
  }
  encode(data: string | ArrayBuffer): ArrayBuffer {
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
    if (bytes.length > MAX_PAYLOAD || this.sent > 0xffffffff)
      throw new Error("PREVIEW_BUFFER_LIMIT");
    const record = new Uint8Array(HEADER + bytes.length);
    record[0] = 1;
    record.set(this.nonce, 1);
    new DataView(record.buffer).setUint32(33, this.sent++);
    record[37] = typeof data === "string" ? 0 : 1;
    record[38] = this.side === "client" ? 0 : 1;
    record.set(bytes, HEADER);
    return record.buffer;
  }
  decode(data: string | ArrayBuffer): string | ArrayBuffer {
    if (
      !(data instanceof ArrayBuffer) ||
      data.byteLength < HEADER ||
      data.byteLength > HEADER + MAX_PAYLOAD ||
      this.received > 0xffffffff
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    const record = new Uint8Array(data);
    if (
      record[0] !== 1 ||
      this.nonce.some((byte, index) => byte !== record[index + 1]) ||
      new DataView(data).getUint32(33) !== this.received ||
      (record[37] !== 0 && record[37] !== 1) ||
      record[38] !== (this.side === "client" ? 1 : 0)
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    const body = data.slice(HEADER);
    const result = record[37] === 0 ? new TextDecoder("utf-8", { fatal: true }).decode(body) : body;
    this.received++;
    return result;
  }
}
