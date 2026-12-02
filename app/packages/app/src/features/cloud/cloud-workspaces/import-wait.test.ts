import { describe, expect, it, vi } from "vitest";
import { waitForImportedRevision } from "./import-wait";

const revision = "a".repeat(64);

describe("cloud import acknowledgement", () => {
  it("does not deliver readiness from a retired in-flight read", async () => {
    let current = true;
    const poll = vi.fn(async () => {
      current = false;
      return revision;
    });
    expect(await waitForImportedRevision({ revision, poll, isCurrent: () => current })).toBe(
      "unconfirmed",
    );
    expect(poll).toHaveBeenCalledTimes(1);
  });

  it("stops polling when the retained transfer panel becomes inactive", async () => {
    let current = true;
    const poll = vi.fn(async () => null);
    expect(
      await waitForImportedRevision({
        revision,
        poll,
        isCurrent: () => current,
        sleep: async () => {
          current = false;
        },
      }),
    ).toBe("unconfirmed");
    expect(poll).toHaveBeenCalledTimes(1);
  });
  it("waits through polls until the cloud reports the acknowledged revision", async () => {
    const poll = vi
      .fn<() => Promise<string | null>>()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(revision);
    const sleep = vi.fn(async () => {});
    await expect(
      waitForImportedRevision({ revision, poll, attempts: 5, intervalMs: 10, sleep }),
    ).resolves.toBe("ready");
    expect(poll).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("keeps an absent acknowledgement visible instead of reporting success", async () => {
    const poll = vi.fn(async () => "b".repeat(64));
    await expect(
      waitForImportedRevision({
        revision,
        poll,
        attempts: 2,
        intervalMs: 1,
        sleep: async () => {},
      }),
    ).resolves.toBe("unconfirmed");
    expect(poll).toHaveBeenCalledTimes(2);
  });

  it("treats a failed read as not yet imported and bounds the window", async () => {
    const poll = vi.fn(async () => {
      throw new Error("CLOUD_UNAVAILABLE");
    });
    await expect(
      waitForImportedRevision({
        revision,
        poll,
        attempts: 3,
        intervalMs: 1,
        sleep: async () => {},
      }),
    ).resolves.toBe("unconfirmed");
    expect(poll).toHaveBeenCalledTimes(3);
  });

  it("refuses an unbounded or invalid window", async () => {
    await expect(
      waitForImportedRevision({
        revision,
        poll: async () => revision,
        attempts: 0,
      }),
    ).rejects.toThrow("CLOUD_IMPORT_WAIT_INVALID");
  });
});
