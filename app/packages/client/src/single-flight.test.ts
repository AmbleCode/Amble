import { expect, test, vi } from "vitest";
import { createSingleFlight } from "./single-flight.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test("a burst of concurrent reads issues one request and shares its result", async () => {
  const flight = createSingleFlight();
  const gate = deferred<string>();
  const start = vi.fn(() => gate.promise);
  const callers = Array.from({ length: 500 }, () => flight.run(start));
  expect(start).toHaveBeenCalledTimes(1);
  gate.resolve("selections");
  expect(await Promise.all(callers)).toEqual(Array.from({ length: 500 }, () => "selections"));
});

test("the next read after settlement starts a fresh request", async () => {
  const flight = createSingleFlight();
  const start = vi.fn().mockResolvedValueOnce("first").mockResolvedValueOnce("second");
  expect(await flight.run(start)).toBe("first");
  expect(await flight.run(start)).toBe("second");
  expect(start).toHaveBeenCalledTimes(2);
});

test("a failed read is shared, then cleared so the next read retries", async () => {
  const flight = createSingleFlight();
  const gate = deferred<string>();
  const start = vi.fn().mockReturnValueOnce(gate.promise).mockResolvedValueOnce("recovered");
  const a = flight.run(start);
  const b = flight.run(start);
  gate.reject(new Error("denied"));
  await expect(a).rejects.toThrow("denied");
  await expect(b).rejects.toThrow("denied");
  expect(await flight.run(start)).toBe("recovered");
});

test("reset keeps a read issued after a write from joining an earlier read", async () => {
  const flight = createSingleFlight();
  const before = deferred<string>();
  const start = vi.fn().mockReturnValueOnce(before.promise).mockResolvedValueOnce("after write");
  const stale = flight.run(start);
  flight.reset();
  expect(await flight.run(start)).toBe("after write");
  before.resolve("before write");
  expect(await stale).toBe("before write");
  expect(start).toHaveBeenCalledTimes(2);
});
