import { afterEach, expect, it, vi } from "vitest";
import { providerSnapshotIcons, replaceProviderSnapshotIcons } from "./provider-icons";

afterEach(() => replaceProviderSnapshotIcons("icon-host", []));

it("does not notify icon subscribers when a refresh carries the same icons", () => {
  const entries = [
    { provider: "a", iconSvg: "<svg/>" },
    { provider: "b", directKeySource: "codex" as const },
    { provider: "c" },
  ];
  replaceProviderSnapshotIcons("icon-host", entries);
  const listener = vi.fn();
  const unsubscribe = providerSnapshotIcons.subscribe(listener);
  try {
    // A remote toggle republishes the catalog several times with unchanged icons.
    for (let i = 0; i < 5; i += 1)
      replaceProviderSnapshotIcons("icon-host", structuredClone(entries));
    expect(listener).not.toHaveBeenCalled();
    replaceProviderSnapshotIcons("icon-host", [{ provider: "a", iconSvg: "<svg id='2'/>" }]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(providerSnapshotIcons.getState().get("icon-host")?.get("a")?.iconSvg).toBe(
      "<svg id='2'/>",
    );
  } finally {
    unsubscribe();
  }
});
