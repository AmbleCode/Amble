// Shared screens navigate over their own stack and `/dots?view=` links, and today's `/dots` links
// keep opening exactly what they open now.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readBotsLocation } from "../../model";
import {
  locationOfHref,
  readSharedLocation,
  router,
  SHARED_VIEWS,
  sharedLocationHref,
  sharedNavigation,
  viewOfPath,
} from "./expo-router";
import { screenPresentation } from "./expo-router/screen";

afterEach(() => sharedNavigation.reset());

const top = () => sharedNavigation.getState().stack.at(-1);

describe("shared locations", () => {
  it("round-trip every shared screen through its /dots link", () => {
    for (const view of SHARED_VIEWS) {
      const location = { view, params: { botId: "writer", id: "r 1/2" } };
      const href = sharedLocationHref(location);
      expect(href.startsWith("/dots?view=")).toBe(true);
      expect(readSharedLocation(href)).toEqual({ kind: "shared", location });
    }
  });

  it("leave today's links to what they open now", () => {
    for (const href of [
      "/dots?specialist=writer",
      "/dots?space=s1&page=p1",
      "/dots?space=s1",
      "#/spaces/s1/pages/p1",
    ]) {
      expect(readSharedLocation(href)).toEqual({ kind: "bots", location: readBotsLocation(href) });
    }
    expect(readSharedLocation("/dots?view=account")).toBeNull();
    expect(readSharedLocation("/dots?view=vault")).toMatchObject({ kind: "shared" });
    expect(readSharedLocation("/settings?view=bots")).toBeNull();
  });

  it("name screens by their route, without route groups", () => {
    expect(viewOfPath("/(tabs)/(bots)/bots")).toBe("bots");
    expect(viewOfPath("/(tabs)/(conversations)")).toBe("conversations");
    expect(viewOfPath("/routine-form")).toBe("routine-form");
    expect(viewOfPath("/vault")).toBe("vault");
    expect(viewOfPath("/account")).toBeNull();
    expect(viewOfPath("/computer")).toBeNull();
    expect(viewOfPath("/organizations")).toBeNull();
  });

  it("refuse parameters today's links own", () => {
    expect(() => locationOfHref({ pathname: "/bot", params: { specialist: "x" } })).toThrow(
      "DOTS_SHARED_PARAM_RESERVED:specialist",
    );
    expect(
      locationOfHref({ pathname: "/routine", params: { routineId: 7, skip: undefined } }),
    ).toEqual({ view: "routine", params: { routineId: "7" } });
    expect(locationOfHref("/skill?slug=notes")).toEqual({
      view: "skill",
      params: { slug: "notes" },
    });
  });
});

describe("the shared router", () => {
  it("pushes, replaces, goes back and dismisses", () => {
    router.push({ pathname: "/bot", params: { botId: "writer" } });
    router.push({ pathname: "/routines", params: { botId: "writer" } });
    expect(top()).toEqual({ view: "routines", params: { botId: "writer" } });
    expect(router.canGoBack()).toBe(true);
    router.replace({ pathname: "/routine", params: { routineId: "r1" } });
    expect(top()?.view).toBe("routine");
    router.back();
    expect(top()?.view).toBe("bot");
    router.push("/memory");
    router.navigate({ pathname: "/bot", params: { botId: "writer" } });
    expect(sharedNavigation.getState().stack.map((entry) => entry.view)).toEqual(["bots", "bot"]);
    router.push("/skills");
    router.dismissAll();
    expect(sharedNavigation.getState().stack.map((entry) => entry.view)).toEqual(["bots"]);
    router.back();
    expect(top()?.view).toBe("bots");
    expect(router.canGoBack()).toBe(false);
  });

  it("sets parameters on the screen on top", () => {
    router.push({ pathname: "/skill", params: { slug: "notes" } });
    router.setParams({ slug: "drafts", picked: "1" });
    expect(top()).toEqual({ view: "skill", params: { slug: "drafts", picked: "1" } });
    router.setParams({ picked: undefined });
    expect(top()).toEqual({ view: "skill", params: { slug: "drafts" } });
  });

  it("goes nowhere for a place Amble does not offer, and says so", () => {
    const refused = vi.fn();
    const stop = sharedNavigation.onRefused(refused);
    router.push("/account");
    router.replace("/computer");
    expect(sharedNavigation.getState().stack.map((entry) => entry.view)).toEqual(["bots"]);
    expect(refused.mock.calls).toEqual([["/account"], ["/computer"]]);
    stop();
  });

  it("opens sheets for form sheets and modals, pages otherwise", () => {
    expect(screenPresentation({ presentation: "formSheet" })).toBe("sheet");
    expect(screenPresentation({ sheetAllowedDetents: [0.5, 1] })).toBe("sheet");
    expect(screenPresentation({ title: "Routines" })).toBe("page");
  });
});
