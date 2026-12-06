import { copyFile, writeFile } from "node:fs/promises";
import path from "node:path";
import * as XLSX from "xlsx";
import { expect, test } from "../support/fixtures";
import { buildHostWorkspaceRoute } from "../../src/utils/host-routes";
import {
  expectFileTabOpen,
  openFileExplorer,
  openFileFromExplorer,
} from "../support/helpers/file-explorer";
import { getServerId } from "../support/helpers/server-id";

const EXAMPLES = path.resolve(__dirname, "../../../../../examples/file-readers");

async function copyExample(repoPath: string, name: string): Promise<void> {
  await copyFile(path.join(EXAMPLES, name), path.join(repoPath, name));
}

async function writeBudgetWorkbook(repoPath: string): Promise<void> {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Work item", "Cost"],
    ["Prototype", 1200],
  ]);
  XLSX.utils.book_append_sheet(workbook, sheet, "Budget");
  await writeFile(
    path.join(repoPath, "budget.xlsx"),
    XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }),
  );
}

test("office, spreadsheet and e-book readers open from the Files tab", async ({
  page,
  withWorkspace,
}) => {
  test.setTimeout(180_000);
  const workspace = await withWorkspace({ prefix: "file-readers-" });
  await copyExample(workspace.repoPath, "proposal.docx");
  await copyExample(workspace.repoPath, "roadmap.pptx");
  await copyExample(workspace.repoPath, "field-guide.epub");
  await writeBudgetWorkbook(workspace.repoPath);
  await page.goto(buildHostWorkspaceRoute(getServerId(), workspace.workspaceId));
  await expect(page.getByTestId("workspace-header-title")).toBeVisible({ timeout: 30_000 });

  await openFileExplorer(page);

  await openFileFromExplorer(page, "proposal.docx");
  await expectFileTabOpen(page, "proposal.docx");
  await expect(page.getByTestId("office-preview").filter({ visible: true })).toBeVisible({
    timeout: 45_000,
  });
  await page.getByRole("button", { name: "Reading", exact: true }).last().click();
  await expect(page.getByText("A calmer project handoff", { exact: true })).toBeVisible();

  await openFileFromExplorer(page, "budget.xlsx");
  await expectFileTabOpen(page, "budget.xlsx");
  await expect(page.getByTestId("spreadsheet-preview").filter({ visible: true })).toBeVisible({
    timeout: 45_000,
  });
  await expect(
    page.getByRole("button", { name: "A2: Prototype", exact: true }).filter({ visible: true }),
  ).toBeVisible();

  await openFileFromExplorer(page, "roadmap.pptx");
  await expectFileTabOpen(page, "roadmap.pptx");
  await expect(page.getByTestId("office-preview").filter({ visible: true })).toBeVisible({
    timeout: 45_000,
  });
  await page.getByRole("button", { name: "Reading", exact: true }).last().click();
  await expect(page.getByText("A useful first delivery", { exact: true })).toBeVisible();

  await openFileFromExplorer(page, "field-guide.epub");
  await expectFileTabOpen(page, "field-guide.epub");
  await expect(page.getByTestId("ebook-preview").filter({ visible: true })).toBeVisible({
    timeout: 45_000,
  });
  await expect(
    page.getByText("A field guide to useful handoffs", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
});
