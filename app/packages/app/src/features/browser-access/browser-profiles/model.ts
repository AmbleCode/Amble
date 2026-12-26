import {
  BrowserProfilesError,
  type BrowserIdentity,
  type BrowserProfileColor,
  type BrowserProfilesBridge,
  type BrowserProfilesData,
  type BrowserProfilesRequest,
  type CookieImportReview,
  type CookieOmission,
} from "./contracts";

export interface BrowserProfileSwitchTarget {
  browserId: string;
  currentProfileId: string;
  /** Checks browser, workspace, pane generation and ordinary (non-private) ownership. */
  isCurrent(): boolean;
  /** Replace the guest only after isCurrent(), preserving address draft/URL/viewport/audio. */
  replaceGuest(profile: BrowserIdentity, isCurrent: () => boolean): Promise<void>;
}

export async function requestBrowserProfiles(
  bridge: BrowserProfilesBridge,
  request: BrowserProfilesRequest,
): Promise<BrowserProfilesData> {
  const response = await bridge.request(request);
  if (!response.ok) throw new BrowserProfilesError(response.code, response.message);
  return response.data;
}

export async function resolveBrowserIdentity(
  bridge: BrowserProfilesBridge,
  profileId: string,
): Promise<BrowserIdentity> {
  const result = await requestBrowserProfiles(bridge, { action: "resolve", profileId });
  if (result.kind !== "profile" || result.profile.id !== profileId)
    throw new BrowserProfilesError(
      "BROWSER_PROFILE_UNAVAILABLE",
      "This browser profile is unavailable. Refresh the list.",
    );
  return result.profile;
}

/** Resolve before touching the live guest, and discard a late reply for a different pane. */
export async function switchBrowserProfile(
  bridge: BrowserProfilesBridge,
  profileId: string,
  target: BrowserProfileSwitchTarget,
): Promise<void> {
  if (!target.isCurrent())
    throw new BrowserProfilesError(
      "BROWSER_PROFILE_SWITCH_STALE",
      "The browser tab changed. Select its profile again.",
    );
  if (profileId === target.currentProfileId) return;
  const profile = await resolveBrowserIdentity(bridge, profileId);
  if (!target.isCurrent())
    throw new BrowserProfilesError(
      "BROWSER_PROFILE_SWITCH_STALE",
      "The browser tab changed. Select its profile again.",
    );
  await target.replaceGuest(profile, target.isCurrent);
}

export interface BrowserProfilesFormState {
  profiles: BrowserIdentity[];
  selectedId: string;
  name: string;
  /** Selected identity colour for the open create or edit form. */
  color: BrowserProfileColor | null;
  /** Bumped when the name field is cleared after a successful create/clone. */
  nameKey: number;
  loading: boolean;
  busy: boolean;
  error: string | null;
  status: string | null;
  review: CookieImportReview | null;
  domains: string[];
}

function cloneStatus(name: string, omissions: CookieOmission[]): string {
  const notes = omissions.map((item) =>
    item.count > 1 ? `${item.reason} (${item.count} cookies)` : item.reason,
  );
  return [`Cloned cookies to ${name}.`, ...notes].join(" ");
}

export function openBrowserProfilesForm(
  bridge: BrowserProfilesBridge,
  initialProfileId = "default",
) {
  let state: BrowserProfilesFormState = {
    profiles: [],
    selectedId: initialProfileId,
    name: "",
    color: null,
    nameKey: 0,
    loading: true,
    busy: false,
    error: null,
    status: null,
    review: null,
    domains: [],
  };
  let closed = false;
  let revision = 0;
  let refreshRevision = 0;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<BrowserProfilesFormState>) => {
    if (!closed) {
      state = { ...state, ...patch };
      listeners.forEach((listener) => listener());
    }
  };
  const message = (error: unknown) =>
    error instanceof BrowserProfilesError
      ? `${error.message} (${error.code})`
      : "Browser profiles could not be updated. Try again. (BROWSER_PROFILE_OPERATION_FAILED)";

  async function refresh(options: { keepError?: boolean } = {}) {
    const sequence = ++refreshRevision;
    publish(options.keepError ? { loading: true } : { loading: true, error: null });
    try {
      const data = await requestBrowserProfiles(bridge, { action: "list" });
      if (closed || sequence !== refreshRevision) return;
      if (data.kind !== "profiles") throw new Error("Unexpected response");
      publish({ profiles: data.profiles, loading: false });
    } catch (error) {
      if (sequence === refreshRevision) publish({ error: message(error), loading: false });
    }
  }

  async function run(operation: () => Promise<void>) {
    if (closed || state.busy) return;
    publish({ busy: true, error: null, status: null });
    try {
      await operation();
    } catch (error) {
      publish({ error: message(error) });
      // Active-tab counts are a snapshot; an in-use refusal means ours was stale.
      if (error instanceof BrowserProfilesError && error.code === "BROWSER_PROFILE_IN_USE")
        void refresh({ keepError: true });
    } finally {
      publish({ busy: false });
    }
  }

  const model = {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getState: () => state,
    close() {
      closed = true;
      revision++;
      refreshRevision++;
      listeners.clear();
      state = { ...state, review: null, domains: [] };
    },
    refresh: () => refresh(),
    setName(name: string) {
      publish({ name });
    },
    setColor(color: BrowserProfileColor | null) {
      publish({ color });
    },
    selectProfile(selectedId: string) {
      revision++;
      publish({ selectedId, review: null, domains: [], error: null, status: null });
    },
    selectDomain(domain: string, selected: boolean) {
      publish({
        domains: selected
          ? [...new Set([...state.domains, domain])]
          : state.domains.filter((item) => item !== domain),
      });
    },
    cancelReview() {
      revision++;
      publish({ review: null, domains: [] });
    },
    create() {
      return run(async () => {
        const name = state.name;
        const color = state.color;
        const data = await requestBrowserProfiles(bridge, {
          action: "create",
          name,
          ...(color ? { color } : {}),
        });
        if (data.kind !== "profile") throw new Error("Unexpected response");
        revision++;
        publish({
          selectedId: data.profile.id,
          name: "",
          color: null,
          nameKey: state.nameKey + 1,
          status: `Created ${data.profile.name}.`,
          review: null,
          domains: [],
        });
        await refresh();
      });
    },
    rename() {
      return run(async () => {
        const selectedId = state.selectedId;
        const color = state.color;
        const data = await requestBrowserProfiles(bridge, {
          action: "rename",
          profileId: selectedId,
          name: state.name,
          ...(color ? { color } : {}),
        });
        if (data.kind !== "profile") throw new Error("Unexpected response");
        publish({ status: `Renamed ${data.profile.name}.` });
        await refresh();
      });
    },
    clone(confirm: (context: { source: string; name: string }) => Promise<boolean>) {
      return run(async () => {
        const profileId = state.selectedId;
        const name = state.name;
        const source = state.profiles.find((item) => item.id === profileId)?.name ?? profileId;
        const opened = revision;
        if (!(await confirm({ source, name: name.trim() })) || closed || revision !== opened)
          return;
        const data = await requestBrowserProfiles(bridge, {
          action: "clone",
          profileId,
          name,
          confirmCookiesOnly: true,
        });
        if (data.kind !== "profile") throw new Error("Unexpected response");
        publish({
          selectedId: data.profile.id,
          name: "",
          nameKey: state.nameKey + 1,
          review: null,
          domains: [],
          status: cloneStatus(data.profile.name, data.omissions ?? []),
        });
        await refresh();
      });
    },
    clearData(confirm: (name: string) => Promise<boolean>) {
      return run(async () => {
        const profileId = state.selectedId;
        const name = state.profiles.find((item) => item.id === profileId)?.name ?? profileId;
        const opened = revision;
        if (!(await confirm(name)) || closed || revision !== opened) return;
        await requestBrowserProfiles(bridge, { action: "clear-data", profileId, confirm: true });
        revision++;
        publish({ review: null, domains: [], status: `Cleared data for ${name}.` });
        await refresh();
      });
    },
    remove(confirm: () => Promise<boolean>) {
      return run(async () => {
        const profileId = state.selectedId;
        const opened = revision;
        if (!(await confirm()) || closed || revision !== opened) return;
        await requestBrowserProfiles(bridge, { action: "delete", profileId, confirm: true });
        revision++;
        publish({ selectedId: "default", review: null, domains: [], status: "Profile removed." });
        await refresh();
      });
    },
    reviewImport() {
      return run(async () => {
        const profileId = state.selectedId;
        const opened = revision;
        const data = await requestBrowserProfiles(bridge, { action: "review-import", profileId });
        if (closed || opened !== revision || data.kind === "cancelled") return;
        if (data.kind !== "review") throw new Error("Unexpected response");
        publish({ review: data.review, domains: data.review.domains.map((item) => item.domain) });
      });
    },
    importCookies() {
      return run(async () => {
        const review = state.review;
        const opened = revision;
        if (!review || review.profileId !== state.selectedId || state.domains.length === 0) return;
        const data = await requestBrowserProfiles(bridge, {
          action: "apply-import",
          token: review.token,
          domains: state.domains,
          confirmReplace: true,
        });
        if (closed || opened !== revision) return;
        if (data.kind !== "imported") throw new Error("Unexpected response");
        publish({
          review: null,
          domains: [],
          status: `Imported ${data.count} cookies across ${data.domains.length} domains.`,
        });
      });
    },
    switchProfile(target: BrowserProfileSwitchTarget, confirm: () => Promise<boolean>) {
      return run(async () => {
        const profileId = state.selectedId;
        const opened = revision;
        if (!(await confirm()) || closed || revision !== opened) return;
        await switchBrowserProfile(bridge, profileId, {
          ...target,
          isCurrent: () => !closed && revision === opened && target.isCurrent(),
        });
        publish({ status: "Browser profile switched." });
        await refresh();
      });
    },
  };
  void refresh();
  return model;
}

export type BrowserProfilesFormModel = ReturnType<typeof openBrowserProfilesForm>;
