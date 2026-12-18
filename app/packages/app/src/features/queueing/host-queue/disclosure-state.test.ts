import { afterEach, describe, expect, it } from "vitest";
import {
  patchQueueDisclosure,
  queueDisclosureScope,
  toggleQueueClosed,
  useQueueDisclosureStore,
} from "./disclosure-state";

const scope = queueDisclosureScope("host", "agent");
const read = () => useQueueDisclosureStore.getState().scopes[scope];

describe("queue disclosure", () => {
  afterEach(() => useQueueDisclosureStore.setState({ scopes: {} }));

  it("closes and reopens one conversation's queue", () => {
    patchQueueDisclosure(scope, { count: 2 });
    toggleQueueClosed(scope);
    expect(read()).toMatchObject({ count: 2, closed: true });
    expect(queueDisclosureScope("host", "other")).not.toBe(scope);
    toggleQueueClosed(scope);
    expect(read()).toMatchObject({ closed: false });
  });

  it("stays closed while messages arrive", () => {
    patchQueueDisclosure(scope, { count: 1 });
    toggleQueueClosed(scope);
    patchQueueDisclosure(scope, { count: 3 });
    expect(read()).toMatchObject({ count: 3, closed: true });
  });
});
