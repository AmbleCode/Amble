import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
// Exercise the shipped patch directly; the app's public Unistyles alias is a test stub.
// Enter through services first, matching Unistyles' circular runtime initialization order.
// @ts-expect-error Unistyles does not attach declarations to its internal ESM paths.
import { services as initializedServices } from "../../../../node_modules/react-native-unistyles/lib/module/web/services.js";
// @ts-expect-error Unistyles does not attach declarations to its internal ESM paths.
import { CSSState as CSSStateImplementation } from "../../../../node_modules/react-native-unistyles/lib/module/web/css/state.js";
// @ts-expect-error Unistyles does not attach declarations to its internal ESM paths.
import { UnistylesRegistry as RegistryImplementation } from "../../../../node_modules/react-native-unistyles/lib/module/web/registry.js";
import type { CSSState } from "../../../../node_modules/react-native-unistyles/lib/typescript/src/web/css/state";
import type { UnistylesRegistry } from "../../../../node_modules/react-native-unistyles/lib/typescript/src/web/registry";

const State = CSSStateImplementation as typeof CSSState;
const Registry = RegistryImplementation as typeof UnistylesRegistry;
const services = { runtime: initializedServices.runtime, state: { getConfig: () => ({}) } };

function element(className: string) {
  const node = document.createElement("div");
  node.className = className;
  document.body.appendChild(node);
  return node;
}

function snapshot(node: HTMLElement) {
  const styles = getComputedStyle(node);
  return {
    width: node.getBoundingClientRect().width,
    height: node.getBoundingClientRect().height,
    color: styles.color,
    opacity: styles.opacity,
  };
}

// The patched state keeps the CSSOM in step incrementally. A full rebuild from state happens when
// the tag gets a new stylesheet (its text was rewritten or it was attached again).
function rebuild(state: CSSState) {
  const tag = document.getElementById("unistyles-web") as HTMLStyleElement;
  tag.textContent = "/* rebuilt */";
  (state as unknown as { sheet: { refresh(): void } }).sheet.refresh();
}

function sheet() {
  return (document.getElementById("unistyles-web") as HTMLStyleElement).sheet!;
}

function classRules() {
  return Array.from(sheet().cssRules).flatMap((rule) =>
    rule instanceof CSSGroupingRule ? Array.from(rule.cssRules) : [rule],
  );
}

describe("patched Unistyles CSS updates in a real browser", () => {
  beforeEach(() => {
    document.getElementById("unistyles-web")?.remove();
    document.body.replaceChildren();
  });

  afterEach(() => {
    document.getElementById("unistyles-web")?.remove();
    document.documentElement.classList.remove("light", "dark");
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("updates and removes styles synchronously without rebuilding unrelated rules", () => {
    const state = new State(services as never);
    state.add("stable", { width: 81, height: 17 });
    const stable = element("stable");
    const stableRule = sheet().cssRules[0];
    const serialize = vi.spyOn(state, "getStyles");
    const node = element("changing");

    state.add("changing", { width: 127, height: 31, color: "red" });
    expect(snapshot(node)).toMatchObject({ width: 127, height: 31, color: "rgb(255, 0, 0)" });
    // A class hash names one style object, so adding it again replaces its declarations.
    state.add("changing", { width: 143, color: "blue" });
    expect(snapshot(node)).toMatchObject({ width: 143, height: 0, color: "rgb(0, 0, 255)" });
    state.remove("changing");
    expect(getComputedStyle(node).color).not.toBe("rgb(0, 0, 255)");
    expect(sheet().cssRules).toHaveLength(1);
    state.add("changing", { width: 97, height: 12 });
    expect(snapshot(node)).toMatchObject({ width: 97, height: 12 });
    expect(sheet().cssRules[0]).toBe(stableRule);
    expect(snapshot(stable)).toMatchObject({ width: 81, height: 17 });
    expect(serialize).not.toHaveBeenCalled();
  });

  it("preserves cascade order across base, media and mq groups, including empty groups", async () => {
    await page.viewport(1000, 700);
    const state = new State(services as never);
    state.set({
      className: "before",
      propertyKey: "width",
      value: "91px",
      mediaQuery: "@media (min-width: 0px)",
    });
    state.add("base", { width: 119, height: 20 });
    state.set({
      className: "after",
      propertyKey: "width",
      value: "177px",
      mediaQuery: "@media (min-width: 600px)",
    });
    state.set({
      className: "mq",
      propertyKey: "width",
      value: "203px",
      mediaQuery: "@media (min-width: 900px)",
      isMq: true,
    });
    rebuild(state);
    const node = element("before base late after mq");
    const serialize = vi.spyOn(state, "getStyles");
    state.add("late", { width: 151 });
    expect(snapshot(node).width).toBe(203);
    state.remove("base");
    state.remove("late");
    state.add("late", { width: 159 });
    expect(snapshot(node).width).toBe(203);
    expect(serialize).not.toHaveBeenCalled();
    await page.viewport(700, 700);
    expect(snapshot(node).width).toBe(177);
    await page.viewport(390, 700);
    // Base rules sit in the first group, so a matching media rule still wins over a base class
    // that was removed and added again.
    expect(snapshot(node).width).toBe(91);
    const incremental = snapshot(node);
    rebuild(state);
    expect(snapshot(node)).toEqual(incremental);
  });

  it("retains pseudo selectors, child selectors and declaration parsing", () => {
    const state = new State(services as never);
    state.add("stable", { height: 10 });
    const node = element("target");
    node.innerHTML = '<span class="child">Child</span>';
    state.add("target", {
      width: 130,
      _hover: { color: "red" },
      _before: { content: '"before"', color: "blue" },
    } as never);
    state.add("target > *", { width: 42, display: "flex", opacity: 0.4 });
    expect(getComputedStyle(node, "::before").content).toBe('"before"');
    expect(snapshot(node.firstElementChild as HTMLElement)).toMatchObject({
      width: 42,
      opacity: "0.4",
    });
    const incremental = snapshot(node);
    rebuild(state);
    expect(snapshot(node)).toEqual(incremental);
    expect(getComputedStyle(node, "::before").color).toBe("rgb(0, 0, 255)");
  });

  it("preserves SSR rules through hydration and synchronous theme updates/reset", () => {
    const ssrTag = document.createElement("style");
    ssrTag.id = "unistyles-web";
    ssrTag.textContent = ".server{width:173px;height:19px;}";
    document.head.appendChild(ssrTag);
    const node = element("server");
    const state = new State(services as never);
    expect(snapshot(node).width).toBe(173);
    state.hydrate({
      mainState: [
        [
          "",
          [
            [
              "server",
              [
                ["width", "173px"],
                ["height", "19px"],
              ],
            ],
          ],
        ],
      ],
      mqState: [],
      config: {},
    });
    state.add("client", { width: 29 });
    expect(snapshot(node)).toMatchObject({ width: 173, height: 19 });
    state.addTheme("light", { colors: { text: "red" } });
    state.addTheme("dark", { colors: { text: "blue" } });
    state.add("server", { color: "var(--colors-text)" });
    document.documentElement.classList.add("light");
    expect(snapshot(node).color).toBe("rgb(255, 0, 0)");
    document.documentElement.classList.replace("light", "dark");
    expect(snapshot(node).color).toBe("rgb(0, 0, 255)");
    state.addTheme("dark", { colors: { text: "green" } });
    rebuild(state);
    expect(snapshot(node).color).toBe("rgb(0, 128, 0)");
    state.reset();
    state.add("fresh", { width: 51, color: "var(--colors-text)" });
    expect(snapshot(element("fresh"))).toMatchObject({ width: 51, color: "rgb(0, 128, 0)" });
    const classes = state.getState().mainState.flatMap(([, entries]) => entries);
    expect(classes.map(([name]) => name)).toEqual(["fresh"]);
    expect(snapshot(node).width).not.toBe(173);
  });

  it("retains tolerant parsing when a selector is unsupported", () => {
    const state = new State(services as never);
    state.add("stable", { width: 69 });
    const node = element("stable");
    expect(() => state.add("unsupported:made-up-pseudo", { width: 44 })).not.toThrow();
    expect(snapshot(node).width).toBe(69);
    state.add("after", { width: 82 });
    expect(snapshot(element("after")).width).toBe(82);
    const incremental = snapshot(node);
    rebuild(state);
    expect(snapshot(node)).toEqual(incremental);
  });

  it("does not retain rules after repeated class mount/unmount cycles", () => {
    const state = new State(services as never);
    state.add("stable", { width: 67 });
    const node = element("stable");
    for (let cycle = 0; cycle < 20; cycle += 1) {
      for (let index = 0; index < 25; index += 1) {
        state.add(`temporary-${index}`, { width: index });
      }
      for (let index = 0; index < 25; index += 1) {
        state.remove(`temporary-${index}`);
      }
      expect(sheet().cssRules).toHaveLength(1);
      expect(state.mainMap.get("")?.size).toBe(1);
    }
    expect(snapshot(node).width).toBe(67);
  });

  it("keeps registry reference counts, reconnect races and reset cleanup intact", async () => {
    const dispose = vi.fn();
    const registry = new Registry({
      ...services,
      runtime: { getTheme: () => ({}), miniRuntime: {} },
      listener: { addStylesheetListeners: () => dispose },
    } as never);
    const { hash } = registry.add({ width: 77 });
    const first = element(hash);
    const second = element(hash);
    registry.connect(first, hash);
    registry.connect(second, hash);
    first.remove();
    expect(await registry.remove(first, hash)).toBe(false);
    expect(snapshot(second).width).toBe(77);
    second.remove();
    const removing = registry.remove(second, hash);
    registry.connect(first, hash);
    expect(await removing).toBe(false);
    expect(await registry.remove(first, hash)).toBe(true);
    // Media groups stay in the sheet, empty, so later groups keep their order.
    expect(classRules()).toHaveLength(0);
    expect(registry.add({ width: 77 }).existingHash).toBe(false);
    registry.getComputedStylesheet((() => ({ item: { width: 77 } })) as never);
    registry.reset();
    expect(dispose).toHaveBeenCalledOnce();
    const fresh = registry.add({ width: 88 });
    expect(snapshot(element(fresh.hash)).width).toBe(88);
    expect(sheet().cssRules).toHaveLength(1);
  });
});
