import { expect, test } from "../support/fixtures";

test("empty Library offers a persistent chat draft and sends through chat creation", async ({
  page,
  e2eWorkerClient,
}, testInfo) => {
  test.setTimeout(180_000);
  const existingProjects = new Set(
    (await e2eWorkerClient.fetchWorkspaces()).entries.map((workspace) => workspace.projectId),
  );
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    // Startup lands on the New workspace screen; the empty Library is its own page.
    await page.goto("/open-project");
    const composer = page.getByTestId("library-chat-composer");
    await expect(composer).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("library-continue-conversation")).toHaveCount(0);
    await expect(page.getByTestId("library-start-chat")).toHaveCount(0);
    const input = composer.getByRole("textbox", { name: "Message agent..." });
    await input.fill("Hello from the Library composer");
    await page.screenshot({ path: testInfo.outputPath("library-chat-desktop.png") });
    await page.reload();
    await expect(input).toHaveValue("Hello from the Library composer", { timeout: 30_000 });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(input).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("library-chat-phone.png") });
    await composer.getByRole("button", { name: "Send message", exact: true }).click();
    await expect(page).toHaveURL(/\/workspace\//, { timeout: 90_000 });
  } finally {
    const createdProjects = new Set(
      (await e2eWorkerClient.fetchWorkspaces()).entries.map((workspace) => workspace.projectId),
    );
    for (const projectId of createdProjects) {
      if (!existingProjects.has(projectId)) await e2eWorkerClient.removeProject(projectId);
    }
  }
});
