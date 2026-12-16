import { expect, type Locator } from "@playwright/test";

/** A failed reply is drawn as a card; the provider's own words sit under Details. */
export async function expectFailedReply(card: Locator, errorMessage: string): Promise<void> {
  await expect(card).toBeVisible({ timeout: 30_000 });
  await card.getByTestId("failed-reply-details-toggle").click();
  await expect(card.getByTestId("failed-reply-details")).toContainText(errorMessage);
}
