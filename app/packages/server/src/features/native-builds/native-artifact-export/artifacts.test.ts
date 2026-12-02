import { expect, test } from "vitest";
import { link, writeFile } from "node:fs/promises";
import path from "node:path";
import { inspectExportArtifact, NativeArtifactExportArtifactGateway } from "./artifacts.js";
import { fixture } from "./test-fixture.js";
import type { NativeArtifactExportReceipt } from "@getpaseo/protocol/native-artifact-export";
test("gateway rejects traversal and hard-linked artifacts", async () => {
  const f = await fixture();
  try {
    await writeFile(path.join(f.directory, "app.ipa"), "bytes");
    await expect(
      inspectExportArtifact(f.directory, "../../app.ipa", f.controller.signal),
    ).rejects.toThrow();
    await link(path.join(f.directory, "app.ipa"), path.join(f.directory, "linked.ipa"));
    await expect(
      inspectExportArtifact(f.directory, "linked.ipa", f.controller.signal),
    ).rejects.toThrow();
  } finally {
    await f.close();
  }
});
test("artifact token is single use, source scoped, and withdrawn after authority changes", async () => {
  const f = await fixture();
  const gateway = new NativeArtifactExportArtifactGateway();
  try {
    await writeFile(path.join(f.directory, "app.ipa"), "bytes");
    const info = await inspectExportArtifact(f.directory, "app.ipa", f.controller.signal);
    const receipt = {
      operationId: "export",
      artifactId: "artifact",
      artifact: { fileName: "app.ipa", size: info.size, sha256: info.sha256 },
    } as NativeArtifactExportReceipt;
    const token = await gateway.prepare(
      { receipt, root: f.directory, path: "app.ipa", revision: info.revision },
      f.authority,
    );
    expect(
      await gateway.request(
        "export",
        "artifact",
        { action: "open", token },
        { ...f.authority, source: {} },
      ),
    ).toMatchObject({ status: "error", code: "DOWNLOAD_DENIED" });
    const opened = await gateway.request(
      "export",
      "artifact",
      { action: "open", token },
      f.authority,
    );
    expect(opened.status).toBe("opened");
    expect(
      await gateway.request("export", "artifact", { action: "open", token }, f.authority),
    ).toMatchObject({ status: "error" });
    f.deny();
    if (opened.status === "opened")
      expect(
        await gateway.request(
          "export",
          "artifact",
          { action: "read", transferId: opened.transferId, offset: 0 },
          f.authority,
        ),
      ).toMatchObject({ status: "error" });
  } finally {
    gateway.dispose();
    await f.close();
  }
});
test("replacement after receipt cannot mint a download token", async () => {
  const f = await fixture();
  const gateway = new NativeArtifactExportArtifactGateway();
  try {
    await writeFile(path.join(f.directory, "app.ipa"), "before");
    const info = await inspectExportArtifact(f.directory, "app.ipa", f.controller.signal);
    await writeFile(path.join(f.directory, "app.ipa"), "after");
    await expect(
      gateway.prepare(
        {
          receipt: {
            operationId: "export",
            artifactId: "artifact",
            artifact: { size: info.size, sha256: info.sha256 },
          } as NativeArtifactExportReceipt,
          root: f.directory,
          path: "app.ipa",
          revision: info.revision,
        },
        f.authority,
      ),
    ).rejects.toThrow("NATIVE_EXPORT_ARTIFACT_CHANGED");
  } finally {
    gateway.dispose();
    await f.close();
  }
});
test("fresh authority wrappers preserve the original source across open and chunk RPCs", async () => {
  const f = await fixture();
  const gateway = new NativeArtifactExportArtifactGateway();
  try {
    await writeFile(path.join(f.directory, "app.ipa"), "bytes");
    const info = await inspectExportArtifact(f.directory, "app.ipa", f.controller.signal);
    const receipt = {
      operationId: "export",
      artifactId: "artifact",
      artifact: { size: info.size, sha256: info.sha256 },
    } as NativeArtifactExportReceipt;
    const token = await gateway.prepare(
      { receipt, root: f.directory, path: "app.ipa", revision: info.revision },
      { ...f.authority },
    );
    const opened = await gateway.request(
      "export",
      "artifact",
      { action: "open", token },
      { ...f.authority },
    );
    expect(opened.status).toBe("opened");
    if (opened.status === "opened")
      expect(
        await gateway.request(
          "export",
          "artifact",
          { action: "read", transferId: opened.transferId, offset: 0 },
          { ...f.authority },
        ),
      ).toMatchObject({ status: "chunk", sha256: info.sha256 });
  } finally {
    gateway.dispose();
    await f.close();
  }
});
test("concurrent artifact hashing reserves four total transfer slots", async () => {
  const f = await fixture();
  const gateway = new NativeArtifactExportArtifactGateway();
  try {
    await writeFile(path.join(f.directory, "app.ipa"), Buffer.alloc(1024 * 1024));
    const info = await inspectExportArtifact(f.directory, "app.ipa", f.controller.signal);
    const results = await Promise.allSettled(
      Array.from({ length: 12 }, (_, index) =>
        gateway.prepare(
          {
            receipt: {
              operationId: "export" + index,
              artifactId: "artifact",
              artifact: { size: info.size, sha256: info.sha256 },
            } as NativeArtifactExportReceipt,
            root: f.directory,
            path: "app.ipa",
            revision: info.revision,
          },
          f.authority,
        ),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(4);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(8);
  } finally {
    gateway.dispose();
    await f.close();
  }
});
