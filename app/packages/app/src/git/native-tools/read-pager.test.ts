import { expect, it, vi } from "vitest";
import { openGitReadPager, type GitReadPagerConfig } from "./read-pager";
interface Page {
  entries: string[];
  nextCursor?: string;
}
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};
it("shows metadata-limit recovery and reads again only after explicit retry", async () => {
  const read = vi
    .fn()
    .mockRejectedValueOnce({ code: "GIT_TOOLS_METADATA_LIMIT" })
    .mockResolvedValueOnce({ entries: ["after maintenance"] });
  const pager = openGitReadPager<Page>();
  pager.configure(configuration(read));
  await flush();
  expect(pager.getState()).toMatchObject({
    load: "error",
    pending: false,
    page: null,
    error: expect.stringContaining("GIT_TOOLS_METADATA_LIMIT: Git metadata"),
  });
  expect(read).toHaveBeenCalledOnce();
  expect(await pager.refresh()).toBe(true);
  expect(pager.getState()).toMatchObject({
    load: "loaded",
    error: null,
    page: { entries: ["after maintenance"] },
  });
  expect(read).toHaveBeenCalledTimes(2);
  pager.close();
});
it("retires only the denied originating page and its pending read without retrying", async () => {
  const before: Page = { entries: ["admitted"], nextCursor: "opaque-next" };
  const after: Page = { entries: ["fresh"], nextCursor: "fresh-next" };
  let resolve!: (page: Page) => void;
  const read = vi
    .fn()
    .mockResolvedValueOnce(before)
    .mockImplementationOnce(
      () =>
        new Promise<Page>((done) => {
          resolve = done;
        }),
    )
    .mockResolvedValueOnce(after);
  const pager = openGitReadPager<Page>((page) => page.nextCursor);
  pager.configure(configuration(read));
  await flush();
  const pending = pager.refresh();
  expect(pager.denyPage(before, "denied current observation")).toBe(true);
  expect(pager.getState()).toMatchObject({
    load: "denied",
    page: null,
    pending: false,
    canNext: false,
    canPrevious: false,
  });
  resolve({ entries: ["late invalid source"] });
  expect(await pending).toBe(false);
  expect(read).toHaveBeenCalledTimes(2);
  expect(await pager.refresh()).toBe(true);
  expect(pager.denyPage(before, "old review failure")).toBe(false);
  expect(pager.getState()).toMatchObject({ load: "loaded", page: after });
  pager.close();
  expect(pager.denyPage(after, "closed source")).toBe(false);
});
it("adopts an authoritative action response without allowing an older inspection to overwrite it", async () => {
  let resolve!: (page: Page) => void;
  const read = vi.fn(
    () =>
      new Promise<Page>((done) => {
        resolve = done;
      }),
  );
  const pager = openGitReadPager<Page>();
  const config = configuration(read);
  pager.configure(config);
  expect(pager.adopt({ entries: ["actual edit pause"] })).toBe(true);
  resolve({ entries: ["old planned inspection"] });
  await flush();
  expect(pager.getState()).toMatchObject({
    load: "loaded",
    page: { entries: ["actual edit pause"] },
  });
  pager.configure({ ...config, active: false });
  expect(pager.adopt({ entries: ["hidden delivery"] })).toBe(false);
  pager.close();
  expect(pager.adopt({ entries: ["closed delivery"] })).toBe(false);
});
it("refreshes retained source after same-port disconnect and reconnect", async () => {
  let resolve!: (page: Page) => void;
  const read = vi
    .fn()
    .mockResolvedValueOnce({ entries: ["before"], nextCursor: "next" })
    .mockImplementationOnce(
      () =>
        new Promise<Page>((done) => {
          resolve = done;
        }),
    )
    .mockResolvedValueOnce({ entries: ["after"] });
  const pager = openGitReadPager<Page>((page) => page.nextCursor);
  const config = configuration(read);
  pager.configure(config);
  await flush();
  const pending = pager.next();
  pager.configure({ ...config, connected: false });
  expect(pager.getState()).toMatchObject({
    load: "offline",
    page: { entries: ["before"] },
    pending: false,
  });
  pager.configure(config);
  await flush();
  resolve({ entries: ["late disconnected source"] });
  expect(await pending).toBe(false);
  expect(pager.getState()).toMatchObject({ load: "loaded", page: { entries: ["after"] } });
  expect(read).toHaveBeenLastCalledWith(undefined);
  pager.close();
});
it("loads when a capability appears on the same active port and retains pages across hidden pauses", async () => {
  const read = vi.fn().mockResolvedValue({ entries: ["available"] });
  const pager = openGitReadPager<Page>();
  const config = configuration(read);
  pager.configure({ ...config, supported: false });
  expect(pager.getState().load).toBe("unsupported");
  expect(read).not.toHaveBeenCalled();
  pager.configure(config);
  await flush();
  expect(pager.getState()).toMatchObject({ load: "loaded", page: { entries: ["available"] } });
  pager.configure({ ...config, active: false });
  pager.configure(config);
  await flush();
  expect(pager.getState().load).toBe("loaded");
  expect(read).toHaveBeenCalledOnce();
  pager.close();
});
function configuration(read: GitReadPagerConfig<Page>["read"]): GitReadPagerConfig<Page> {
  return {
    scopeKey: '["host","workspace"]',
    authorityKey: "owner",
    queryKey: "history:HEAD",
    active: true,
    connected: true,
    supported: true,
    authorized: true,
    read,
  };
}
it("purges repository settings after metadata refusal instead of retaining an editable old page", async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce({ entries: ["private local config"], nextCursor: "old-token" })
    .mockRejectedValueOnce({ code: "GIT_TOOLS_SETTINGS_METADATA_DENIED" });
  const pager = openGitReadPager<Page>((page) => page.nextCursor);
  pager.configure(configuration(read));
  await flush();
  expect(pager.getState().page?.entries).toEqual(["private local config"]);
  expect(await pager.refresh()).toBe(false);
  expect(pager.getState()).toMatchObject({
    load: "denied",
    page: null,
    canNext: false,
    canPrevious: false,
  });
  expect(read).toHaveBeenCalledTimes(2);
  pager.close();
});
it("uses opaque host cursors and retains only the current page's source", async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce({ entries: ["first"], nextCursor: "opaque-signed-next" })
    .mockResolvedValueOnce({ entries: ["second"] })
    .mockResolvedValueOnce({ entries: ["first"], nextCursor: "opaque-signed-next" });
  const pager = openGitReadPager<Page>((page) => page.nextCursor);
  pager.configure(configuration(read));
  await flush();
  expect(await pager.next()).toBe(true);
  expect(read).toHaveBeenLastCalledWith("opaque-signed-next");
  expect(pager.getState().page?.entries).toEqual(["second"]);
  expect(pager.getState().pageNumber).toBe(1);
  expect(await pager.previous()).toBe(true);
  expect(read).toHaveBeenLastCalledWith(undefined);
  expect(pager.getState().pageNumber).toBe(0);
  pager.close();
});
it("rejects a late previous-scope page and pauses queries while hidden", async () => {
  let resolve!: (page: Page) => void;
  const read = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<Page>((done) => {
          resolve = done;
        }),
    )
    .mockResolvedValue({ entries: ["current"], nextCursor: "next" });
  const pager = openGitReadPager<Page>((page) => page.nextCursor);
  const config = configuration(read);
  pager.configure(config);
  pager.configure({ ...config, scopeKey: '["host","other-workspace"]' });
  await flush();
  resolve({ entries: ["PRIVATE_OLD_SOURCE"] });
  await flush();
  expect(pager.getState().page?.entries).toEqual(["current"]);
  pager.configure({ ...config, scopeKey: '["host","other-workspace"]', active: false });
  expect(await pager.next()).toBe(false);
  expect(read).toHaveBeenCalledTimes(2);
  pager.close();
});
it("purges source on hidden authority loss and suppresses reads after close", async () => {
  const read = vi.fn().mockResolvedValue({ entries: ["owner source"] });
  const pager = openGitReadPager<Page>();
  const config = configuration(read);
  pager.configure(config);
  await flush();
  pager.configure({ ...config, active: false, authorized: false, authorityKey: "revoked" });
  expect(pager.getState()).toMatchObject({ page: null, load: "denied", pending: false });
  pager.close();
  expect(await pager.refresh()).toBe(false);
  expect(read).toHaveBeenCalledOnce();
});
it("retains a clearly failed same-source page for stale-cursor recovery, but purges denied source", async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce({ entries: ["approved"], nextCursor: "next" })
    .mockRejectedValueOnce(Object.assign(new Error("opaque"), { code: "GIT_TOOLS_STALE_CURSOR" }))
    .mockRejectedValueOnce(Object.assign(new Error("opaque"), { code: "GIT_TOOLS_PATH_DENIED" }));
  const pager = openGitReadPager<Page>((page) => page.nextCursor);
  pager.configure(configuration(read));
  await flush();
  expect(await pager.next()).toBe(false);
  expect(pager.getState()).toMatchObject({
    load: "error",
    page: { entries: ["approved"] },
    pageNumber: 0,
  });
  expect(await pager.refresh()).toBe(false);
  expect(pager.getState()).toMatchObject({ load: "denied", page: null, canNext: false });
  pager.close();
});
