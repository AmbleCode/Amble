import { expect, type Locator } from "@playwright/test";

/** A failed reply is drawn as a card; the provider's own words sit under Details. */
export async function expectFailedReply(card: Locator, errorMessage: string): Promise<void> {
  await expect(card).toBeVisible({ timeout: 30_000 });
  // History arriving after a reload remounts the card, which closes its Details again.
  const details = card.getByTestId("failed-reply-details");
  await expect(async () => {
    if (!(await details.isVisible())) await card.getByTestId("failed-reply-details-toggle").click();
    await expect(details).toContainText(errorMessage, { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
}
