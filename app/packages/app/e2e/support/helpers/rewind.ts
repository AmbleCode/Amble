import { expect, type Page } from "@playwright/test";

/** Picks a mode in an open rewind menu and confirms its restoration review. */
export async function confirmRewind(
  page: Page,
  mode: "conversation" | "files" | "both",
): Promise<void> {
  const option = page.getByTestId(`rewind-menu-${mode}`);
  // Menus mount offscreen while their anchor and content are measured.
  await expect(option).toBeInViewport({ ratio: 1 });
  await option.click();
  await page.getByTestId("rewind-confirm").click();
}
