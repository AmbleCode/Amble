import libarchive from "./decoder/libarchive.cjs";
import { scanLibarchive } from "./libarchive-adapter";
import type { ArchiveWasmModule } from "./libarchive-adapter";
declare const __ARCHIVE_WASM_BASE64__: string;
const native = globalThis as unknown as {
  ReactNativeWebView: { postMessage(value: string): void };
};
let busy = false;
function sendBridgeResponse(value: unknown) {
  const send = native.ReactNativeWebView.postMessage.bind(native.ReactNativeWebView);
  send(JSON.stringify(value));
}
function decode(value: string) {
  const text = atob(value);
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}
function encode(bytes: Uint8Array) {
  let value = "";
  for (let i = 0; i < bytes.length; i += 8192)
    value += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(value);
}
async function receive(event: Event) {
  if (
    busy ||
    !("data" in event) ||
    typeof event.data !== "string" ||
    event.data.length > 24 * 1024 * 1024
  )
    return;
  busy = true;
  let id: unknown;
  try {
    const request = JSON.parse(event.data);
    id = request.id;
    if (
      !Number.isSafeInteger(id) ||
      typeof request.bytes !== "string" ||
      (request.selected && typeof request.selected !== "string")
    )
      throw new Error();
    const result = await scanLibarchive(
      decode(request.bytes),
      async () =>
        (await libarchive({
          wasmBinary: decode(__ARCHIVE_WASM_BASE64__),
          print: () => undefined,
          printErr: () => undefined,
        })) as unknown as ArchiveWasmModule,
      request.selected,
    );
    sendBridgeResponse({
      id,
      ok: true,
      members: result.members,
      selected: result.selected ? encode(result.selected) : undefined,
    });
  } catch (error) {
    sendBridgeResponse({
      id,
      ok: false,
      code: error instanceof Error && "code" in error ? error.code : "ARCHIVE_RUNTIME_FAILED",
    });
  }
}
document.addEventListener("message", receive);
window.addEventListener("message", receive);
