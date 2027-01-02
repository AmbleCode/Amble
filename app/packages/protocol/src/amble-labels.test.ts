import { describe, expect, it } from "vitest";

import {
  currentLabelKey,
  earlierLabelKey,
  withBothLabelNames,
  withBothLabelNamesDeep,
} from "./amble-labels.js";

describe("amble labels", () => {
  it("maps keys and families both ways", () => {
    expect(currentLabelKey("paseo.parent-agent-id")).toBe("amble.parent-agent-id");
    expect(earlierLabelKey("amble.open-agent-tab.c1")).toBe("paseo.open-agent-tab.c1");
    expect(earlierLabelKey("amble.cross-host.child.x")).toBe("lyre.cross-host.child.x");
    expect(currentLabelKey("mine")).toBe("mine");
    expect(earlierLabelKey("amble.sandbox")).toBe("amble.sandbox");
  });

  it("keeps both spellings holding the value written last", () => {
    const uneven = { "amble.parent-agent-id": "new", "paseo.parent-agent-id": "old" };
    expect(withBothLabelNames(uneven)["paseo.parent-agent-id"]).toBe("new");
    expect(withBothLabelNames(uneven, "earlier")["amble.parent-agent-id"]).toBe("old");
    expect(withBothLabelNames({ "paseo.schedule-id": "s" })).toEqual({
      "paseo.schedule-id": "s",
      "amble.schedule-id": "s",
    });
  });

  it("removes both spellings when a patch removes one", () => {
    expect(withBothLabelNames({ "amble.parent-agent-id": null })).toEqual({
      "amble.parent-agent-id": null,
      "paseo.parent-agent-id": null,
    });
  });

  it("reaches label maps inside a message and leaves the rest alone", () => {
    const plain = { type: "x", payload: { items: [{ labels: { mine: "1" } }] } };
    expect(withBothLabelNamesDeep(plain)).toBe(plain);
    expect(
      withBothLabelNamesDeep({ payload: { agent: { labels: { "amble.routing.list": "a" } } } }),
    ).toEqual({
      payload: { agent: { labels: { "amble.routing.list": "a", "lyre.routing.list": "a" } } },
    });
  });
});
