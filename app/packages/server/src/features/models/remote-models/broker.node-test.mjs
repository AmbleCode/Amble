import assert from "node:assert/strict";
import { test } from "node:test";
import { RemoteModelBroker } from "./broker.ts";

const selected = { sourceServerId: "desktop", provider: "deepseek", model: "reasoner" };
function connection(broker, sourceServerId = selected.sourceServerId) {
  const sent = [];
  const canceled = [];
  let authorized = true;
  const route = broker.register(sourceServerId, [selected], {
    isAuthorized: () => authorized,
    send: (message) => sent.push(message),
    cancel: (requestId) => canceled.push(requestId),
  });
  return { ...route, sent, canceled, revoke: () => (authorized = false) };
}
const failsWith = (code) => (error) => error.code === code && error.message.endsWith(`[${code}]`);

test("routes only the exact selected source/provider/model and correlates once", async (t) => {
  const broker = new RemoteModelBroker();
  t.after(() => broker.close());
  const route = connection(broker);
  assert.equal(broker.isAvailable(selected), true);
  assert.equal(broker.isAvailable({ ...selected, sourceServerId: "laptop" }), false);
  assert.equal(broker.isAvailable({ ...selected, model: "other" }), false);
  assert.equal(broker.isAvailable({ ...selected, provider: "other" }), false);
  const result = broker.bind(selected).complete({ prompt: "hello" });
  const [request] = route.sent;
  assert.deepEqual(request.model, selected);
  assert.deepEqual(request.input, { prompt: "hello" });
  assert.equal(route.receive(request.requestId, { value: "answer" }), true);
  assert.equal(route.receive(request.requestId, { value: "replay" }), false);
  assert.equal(await result, "answer");
});

test("another connection cannot complete an owned request", async (t) => {
  const broker = new RemoteModelBroker();
  t.after(() => broker.close());
  const first = connection(broker);
  const other = connection(broker);
  const result = broker.bind(selected).complete("question");
  const id = first.sent[0].requestId;
  assert.equal(other.receive(id, { value: "wrong computer" }), false);
  assert.equal(first.receive(id, { value: "right computer" }), true);
  assert.equal(await result, "right computer");
});

test("disconnect retires pending work and pinned bindings never migrate", async (t) => {
  const broker = new RemoteModelBroker();
  t.after(() => broker.close());
  const first = connection(broker);
  const other = connection(broker);
  const binding = broker.bind(selected);
  const result = binding.complete("question");
  first.dispose();
  assert.equal(binding.signal.aborted, true);
  await assert.rejects(result, failsWith("REMOTE_MODEL_OFFLINE"));
  await assert.rejects(binding.complete("retry"), failsWith("REMOTE_MODEL_OFFLINE"));
  assert.equal(other.sent.length, 0);
  assert.equal(first.canceled.length, 1);
  assert.equal(first.receive(first.sent[0].requestId, { value: "late" }), false);
  assert.equal(broker.isAvailable(selected), true); // A *new* session may bind the other route.
});

test("revocation rejects an in-flight reply before exposing its content", async (t) => {
  const broker = new RemoteModelBroker();
  t.after(() => broker.close());
  const route = connection(broker);
  const binding = broker.bind(selected);
  const result = binding.complete("question");
  route.revoke();
  assert.equal(route.receive(route.sent[0].requestId, { value: "private response" }), false);
  await assert.rejects(result, failsWith("REMOTE_MODEL_DENIED"));
  assert.equal(binding.signal.aborted, true);
  assert.equal(broker.isAvailable(selected), false);
});

test("live permission loss prevents another request", async (t) => {
  const broker = new RemoteModelBroker();
  t.after(() => broker.close());
  const route = connection(broker);
  const binding = broker.bind(selected);
  route.revoke();
  await assert.rejects(binding.complete("denied"), failsWith("REMOTE_MODEL_DENIED"));
  assert.equal(route.sent.length, 0);
});

test("cancel releases capacity, cancels upstream and ignores a late reply", async (t) => {
  const broker = new RemoteModelBroker({ maxPendingPerRoute: 1 });
  t.after(() => broker.close());
  const route = connection(broker);
  const binding = broker.bind(selected);
  const controller = new AbortController();
  const first = binding.complete("first", controller.signal);
  await assert.rejects(binding.complete("overflow"), failsWith("REMOTE_MODEL_BUSY"));
  controller.abort();
  await assert.rejects(first, failsWith("REMOTE_MODEL_CANCELED"));
  assert.equal(route.receive(route.sent[0].requestId, { value: "late" }), false);
  const second = binding.complete("second");
  route.receive(route.sent[1].requestId, { value: "ok" });
  assert.equal(await second, "ok");
  assert.deepEqual(route.canceled, [route.sent[0].requestId]);
});

test("already canceled requests never leave the host", async (t) => {
  const broker = new RemoteModelBroker();
  t.after(() => broker.close());
  const route = connection(broker);
  await assert.rejects(
    broker.bind(selected).complete("canceled", AbortSignal.abort()),
    failsWith("REMOTE_MODEL_CANCELED"),
  );
  assert.equal(route.sent.length, 0);
});

test("timeout settles once and cancels upstream", async (t) => {
  const broker = new RemoteModelBroker({ timeoutMs: 5 });
  t.after(() => broker.close());
  const route = connection(broker);
  await assert.rejects(broker.bind(selected).complete("slow"), failsWith("REMOTE_MODEL_TIMEOUT"));
  assert.deepEqual(route.canceled, [route.sent[0].requestId]);
  assert.equal(route.receive(route.sent[0].requestId, { value: "late" }), false);
});

test("transport failures never echo raw error text and cancellation can throw", async (t) => {
  const broker = new RemoteModelBroker();
  t.after(() => broker.close());
  const route = broker.register("desktop", [selected], {
    isAuthorized: () => true,
    send: () => {
      throw new Error("Authorization: synthetic-secret");
    },
    cancel: () => {
      throw new Error("transport gone");
    },
  });
  await assert.rejects(
    broker.bind(selected).complete("question"),
    failsWith("REMOTE_MODEL_FAILED"),
  );
  assert.doesNotThrow(() => route.dispose());
});

test("binding snapshots the selected identity", async (t) => {
  const broker = new RemoteModelBroker();
  t.after(() => broker.close());
  const route = connection(broker);
  const mutable = { ...selected };
  const binding = broker.bind(mutable);
  mutable.sourceServerId = "unselected-host";
  const result = binding.complete("question");
  assert.equal(route.sent[0].model.sourceServerId, "desktop");
  route.receive(route.sent[0].requestId, { value: "ok" });
  await result;
});

test("shutdown cancels all routes and cannot be reopened", async () => {
  const broker = new RemoteModelBroker();
  const route = connection(broker);
  const result = broker.bind(selected).complete("question");
  broker.close();
  await assert.rejects(result, failsWith("REMOTE_MODEL_OFFLINE"));
  assert.equal(route.canceled.length, 1);
  assert.equal(broker.isAvailable(selected), false);
  assert.throws(() => connection(broker), failsWith("REMOTE_MODEL_OFFLINE"));
});
