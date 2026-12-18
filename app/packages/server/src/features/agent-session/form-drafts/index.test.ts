import { expect, test } from "vitest";
import type { SessionOutboundMessage } from "../../../server/messages.js";
import { FormDraftStore, FormDraftsSession, formDraftStoreFor } from "./index.js";

function session(store: FormDraftStore, access = { read: true, write: true, exists: true }) {
  const sent: SessionOutboundMessage[] = [];
  const subject = new FormDraftsSession({
    store,
    canRead: () => access.read,
    canWrite: () => access.write,
    agentExists: async () => access.exists,
    emitForSource: (message) => sent.push(message),
  });
  const target = { requestId: "r", agentId: "bot", key: "form" };
  return {
    get: async () => {
      await subject.dispatch({ type: "agent.form_draft.get.request", ...target });
      return sent.at(-1);
    },
    set: async (values: Record<string, string> | null) => {
      await subject.dispatch({ type: "agent.form_draft.set.request", ...target, values });
      return sent.at(-1);
    },
  };
}

test("what one device saves another reads, with its age, until it is removed", async () => {
  let now = 1_000;
  const store = new FormDraftStore(() => now);
  const phone = session(store);
  const laptop = session(store);
  await phone.set({ city: "Vienna" });
  now += 5_000;
  expect(await laptop.get()).toMatchObject({
    payload: { values: { city: "Vienna" }, ageMs: 5_000, error: null },
  });
  await laptop.set(null);
  expect(await phone.get()).toMatchObject({ payload: { values: null } });
});

test("a draft is gone after a day", () => {
  let now = 0;
  const store = new FormDraftStore(() => now);
  store.set("bot", "form", { city: "Vienna" });
  now = 24 * 60 * 60 * 1000;
  expect(store.get("bot", "form")).toBeNull();
});

test("the oldest draft makes room", () => {
  const store = new FormDraftStore();
  for (let i = 0; i <= 256; i++) store.set("bot", `form-${i}`, { a: "x" });
  expect(store.get("bot", "form-0")).toBeNull();
  expect(store.get("bot", "form-256")).not.toBeNull();
});

test("reading needs read access, saving needs write access, both need the chat", async () => {
  const store = new FormDraftStore();
  store.set("bot", "form", { city: "Vienna" });
  const readOnly = session(store, { read: true, write: false, exists: true });
  expect(await readOnly.set(null)).toMatchObject({ payload: { error: "AGENT_FORM_DRAFT_DENIED" } });
  expect(store.get("bot", "form")).not.toBeNull();
  const blind = session(store, { read: false, write: false, exists: true });
  expect(await blind.get()).toMatchObject({
    payload: { values: null, error: "AGENT_FORM_DRAFT_DENIED" },
  });
  const unknown = session(store, { read: true, write: true, exists: false });
  expect(await unknown.get()).toMatchObject({
    payload: { values: null, error: "AGENT_FORM_DRAFT_UNAVAILABLE" },
  });
});

test("one store per host", () => {
  const host = {};
  expect(formDraftStoreFor(host)).toBe(formDraftStoreFor(host));
  expect(formDraftStoreFor(host)).not.toBe(formDraftStoreFor({}));
});
