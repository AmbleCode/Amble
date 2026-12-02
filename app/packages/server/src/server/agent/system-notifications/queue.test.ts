import { expect, test, vi } from "vitest";
import { SystemNotificationQueue, type NotificationDelivery } from "./index.js";

test("retains results while input is pending and delivers every result after resolution", async () => {
  let wake: () => void = () => {};
  let blocked = true;
  const delivered: string[] = [];
  const unsubscribe = vi.fn();
  const queue = new SystemNotificationQueue((_agentId, changed) => {
    wake = changed;
    return unsubscribe;
  });
  const deliver = (result: string) => async (): Promise<NotificationDelivery> => {
    if (blocked) return "deferred";
    delivered.push(result);
    return "delivered";
  };
  const first = queue.enqueue("parent", deliver("worker A"));
  const second = queue.enqueue("parent", deliver("worker B"));
  await Promise.resolve();
  expect(delivered).toEqual([]);
  blocked = false;
  wake();
  await Promise.all([first, second]);
  expect(delivered).toEqual(["worker A", "worker B"]);
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});

test("another recipient can process results while a parent is blocked", async () => {
  const queue = new SystemNotificationQueue(() => () => {});
  const blocked = queue.enqueue("parent A", async () => "deferred");
  const deliver = vi.fn(async (): Promise<NotificationDelivery> => "delivered");
  await queue.enqueue("parent B", deliver);
  expect(deliver).toHaveBeenCalledTimes(1);
  queue.dispose();
  await blocked;
});

test("runtime settlement wakes retained results without a timer or another message", async () => {
  let busy = true;
  const queue = new SystemNotificationQueue(() => () => {});
  const deliver = vi.fn(
    async (): Promise<NotificationDelivery> => (busy ? "deferred" : "delivered"),
  );
  const completed = queue.enqueue("parent", deliver);
  await Promise.resolve();
  busy = false;
  queue.wake("parent");
  await completed;
  expect(deliver).toHaveBeenCalledTimes(2);
});

test("shutdown removes subscriptions and does not run pending callbacks again", async () => {
  let wake: () => void = () => {};
  const unsubscribe = vi.fn();
  const queue = new SystemNotificationQueue((_agentId, changed) => {
    wake = changed;
    return unsubscribe;
  });
  const deliver = vi.fn(async (): Promise<NotificationDelivery> => "deferred");
  const completed = queue.enqueue("parent", deliver);
  await Promise.resolve();
  queue.dispose();
  wake();
  await completed;
  expect(deliver).toHaveBeenCalledTimes(1);
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});

test("a delivery failure is reported without preventing a different result from arriving", async () => {
  const queue = new SystemNotificationQueue(() => () => {});
  const error = new Error("provider rejected notification");
  const failure = queue.enqueue("parent", async () => {
    throw error;
  });
  const observedFailure = expect(failure).rejects.toBe(error);
  const deliver = vi.fn(async (): Promise<NotificationDelivery> => "delivered");
  await queue.enqueue("parent", deliver);
  await observedFailure;
  expect(deliver).toHaveBeenCalledTimes(1);
});
