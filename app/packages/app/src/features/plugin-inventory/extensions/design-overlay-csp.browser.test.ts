import { expect, test } from "vitest";
import { previewDocumentWithBridge } from "../../../../../../extensions/amble-design/client/frames";
import { OVERLAY_RUNTIME_SOURCE } from "../../../../../../extensions/amble-design/client/comments/overlay-runtime";

const NONCE = "0123456789abcdef0123456789abcdef";
const RELAY = "addEventListener('message',function(e){parent.postMessage({relay:e.data},'*')});";

async function sha256(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`;
}

// A srcdoc frame inherits its parent's policy. The outer frame stands in for the desktop
// renderer: it carries a script-src with hashes or a nonce and no unsafe-inline, as the real one does.
async function runUnderPolicy(
  allowed: string[],
  preview = previewDocumentWithBridge("<h1>Hello</h1>", NONCE),
): Promise<boolean> {
  const inner = preview.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  const outer =
    `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${allowed.join(" ")}">` +
    `<script>${RELAY}</script><iframe sandbox="allow-scripts" srcdoc="${inner}"></iframe>`;
  let ready = false;
  const onMessage = (event: MessageEvent) => {
    const relayed = (event.data as { relay?: { type?: string; nonce?: string } } | null)?.relay;
    if (relayed?.type === "ready" && relayed.nonce === NONCE) ready = true;
  };
  window.addEventListener("message", onMessage);
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("srcdoc", outer);
  document.body.appendChild(frame);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  frame.remove();
  window.removeEventListener("message", onMessage);
  return ready;
}

test("the injected picker runs under a hash-only script policy when its hash is allowed", async () => {
  const overlay = await sha256(OVERLAY_RUNTIME_SOURCE.replace(/\r\n?/g, "\n"));
  expect(await runUnderPolicy([await sha256(RELAY), overlay])).toBe(true);
});

test("the same frame is blocked when the policy lacks that hash", async () => {
  expect(await runUnderPolicy([await sha256(RELAY)])).toBe(false);
});

// Released desktop builds before the overlay hash keep a nonce-only policy. The add-on carries the
// host nonce on its runtime tag, so Edit and Comments work there without a desktop update.
test("the picker runs under a nonce-only policy when the tag carries the host nonce", async () => {
  const hostNonce = "abcdefghijklmnopqrstuvwx";
  const preview = previewDocumentWithBridge("<h1>Hello</h1>", NONCE, hostNonce);
  expect(await runUnderPolicy([await sha256(RELAY), `'nonce-${hostNonce}'`], preview)).toBe(true);
});

test("the picker is still blocked under a nonce-only policy with a different nonce", async () => {
  expect(await runUnderPolicy([await sha256(RELAY), `'nonce-zzzzzzzzzzzzzzzzzzzzzzzz'`])).toBe(
    false,
  );
});
