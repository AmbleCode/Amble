import { expect, test } from "vitest";
import { providerRunOptions } from "./provider-run-options.js";

test("drops submittedAttachments before options reach a provider", () => {
  const options = providerRunOptions({
    reasoningSummary: "auto",
    submittedAttachments: [
      {
        type: "uploaded_file",
        id: "upload_1",
        fileName: "report.md",
        mimeType: "text/markdown",
        size: 4,
        path: "/uploads/upload_1/report.md",
      },
    ],
  });
  expect(options).toEqual({ reasoningSummary: "auto" });
  expect(options).not.toHaveProperty("submittedAttachments");
});
