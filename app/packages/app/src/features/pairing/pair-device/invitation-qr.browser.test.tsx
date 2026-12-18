import { act } from "react";
import { createRoot } from "react-dom/client";
import { page } from "vitest/browser";
import { expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { PairingLinkQr } from "./invitation-qr.web";

void i18n;

const INVITATION = "https://lyrestudio.net/connect?offer=" + "a".repeat(180);
it("keeps the complete pairing QR visible inside a 320px tile", async () => {
  await page.viewport(320, 568);
  const container = document.createElement("div");
  container.style.cssText = "display:flex;flex-direction:column;width:320px";
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<PairingLinkQr link={INVITATION} />));
    await vi.waitFor(() => {
      const image = container.querySelector<HTMLElement>('[aria-label="Pairing QR code"]');
      expect(image).not.toBeNull();
      const box = image!.getBoundingClientRect();
      const tile = image!.parentElement!.getBoundingClientRect();
      expect(box.width).toBeGreaterThan(0);
      expect(box.height).toBeGreaterThan(0);
      expect(box.left).toBeGreaterThanOrEqual(tile.left);
      expect(box.right).toBeLessThanOrEqual(tile.right);
      expect(box.top).toBeGreaterThanOrEqual(tile.top);
      expect(box.bottom).toBeLessThanOrEqual(tile.bottom);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(320);
    });
    await page.screenshot({
      path: "../../../../../../../output/paseo-intake-20261015/pairing-qr-320.png",
      element: document.body,
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
