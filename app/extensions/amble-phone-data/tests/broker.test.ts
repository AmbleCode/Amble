import { describe, expect, it } from "vitest";
import { createBroker, type Phone, type PhoneRequest } from "../server/broker";

function phone(instance: string, offers: Phone["offers"]) {
  const sent: PhoneRequest[] = [];
  return {
    sent,
    phone: { instance, deviceName: instance, offers, send: (request) => sent.push(request) },
  } satisfies { sent: PhoneRequest[]; phone: Phone };
}

const call = { agentId: "a", op: "calendar.events" as const, args: {} };

describe("phone broker", () => {
  it("asks the one phone that shares a kind and returns its answer", async () => {
    const broker = createBroker();
    const mine = phone("p1", [{ kind: "calendar", write: false }]);
    broker.register(mine.phone);
    const answered = broker.execute(call);
    broker.receive({ requestId: mine.sent[0]!.requestId, ok: true, data: [1] });
    await expect(answered).resolves.toEqual({ ok: true, data: [1], deviceName: "p1" });
  });

  it("does not send a change to a phone that shares only reading", async () => {
    const broker = createBroker();
    const mine = phone("p1", [{ kind: "calendar", write: false }]);
    broker.register(mine.phone);
    await expect(broker.execute({ ...call, op: "calendar.add" })).resolves.toMatchObject({
      code: "not_shared",
    });
    expect(mine.sent).toEqual([]);
  });

  it("asks which phone when two share a kind", async () => {
    const broker = createBroker();
    broker.register(phone("p1", [{ kind: "calendar", write: false }]).phone);
    const second = phone("p2", [{ kind: "calendar", write: false }]);
    broker.register(second.phone);
    await expect(broker.execute(call)).resolves.toMatchObject({ code: "ambiguous" });
    const answered = broker.execute({ ...call, phoneId: "p2" });
    broker.receive({ requestId: second.sent[0]!.requestId, ok: true });
    await expect(answered).resolves.toMatchObject({ ok: true });
  });

  it("fails a waiting request when the phone leaves or registers again", async () => {
    const broker = createBroker();
    const release = broker.register(phone("p1", [{ kind: "calendar", write: false }]).phone);
    const first = broker.execute(call);
    release();
    await expect(first).resolves.toMatchObject({ code: "not_open" });
    broker.register(phone("p1", [{ kind: "calendar", write: false }]).phone);
    const second = broker.execute(call);
    broker.register(phone("p1", [{ kind: "calendar", write: false }]).phone);
    await expect(second).resolves.toMatchObject({ code: "not_open" });
    expect(broker.phones()).toHaveLength(1);
  });

  it("gives up when nobody answers", async () => {
    const broker = createBroker({ readTimeoutMs: 5 });
    broker.register(phone("p1", [{ kind: "calendar", write: false }]).phone);
    await expect(broker.execute(call)).resolves.toMatchObject({ code: "not_open" });
  });

  it("refuses an answer that is too large", async () => {
    const broker = createBroker();
    const mine = phone("p1", [{ kind: "calendar", write: false }]);
    broker.register(mine.phone);
    const answered = broker.execute(call);
    broker.receive({ requestId: mine.sent[0]!.requestId, ok: true, data: "x".repeat(200_001) });
    await expect(answered).resolves.toMatchObject({ code: "invalid" });
  });
});
