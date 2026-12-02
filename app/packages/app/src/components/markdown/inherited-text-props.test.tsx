/** @vitest-environment jsdom */
import { createContext, memo, useContext } from "react";
import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { inheritedTextPropsEqual } from "./inherited-text-props";

it("skips unchanged leaves while accepting changed text, inherited style and link context", () => {
  const LinkContext = createContext("first link");
  let renders = 0;
  const Leaf = memo(function Leaf({
    children,
    inheritedStyles,
  }: {
    children: string;
    inheritedStyles: { color: string };
  }) {
    renders++;
    const link = useContext(LinkContext);
    return (
      <span style={inheritedStyles}>
        {children}:{link}
      </span>
    );
  }, inheritedTextPropsEqual);
  const tree = (text: string, color: string, link = "first link") => (
    <LinkContext.Provider value={link}>
      {/* Deliberately reproduce the AST renderer's fresh inherited object. */}
      {/* oxlint-disable-next-line react-perf/jsx-no-new-object-as-prop */}
      <Leaf inheritedStyles={{ color }}>{text}</Leaf>
    </LinkContext.Provider>
  );
  const view = render(tree("unchanged", "red"));
  for (let index = 0; index < 40; index++) view.rerender(tree("unchanged", "red"));
  expect(renders).toBe(1);
  view.rerender(tree("updated", "red"));
  expect(renders).toBe(2);
  view.rerender(tree("updated", "blue"));
  expect(renders).toBe(3);
  view.rerender(tree("updated", "blue", "new link"));
  expect(renders).toBe(4);
  expect(view.container.textContent).toBe("updated:new link");
  expect(view.container.querySelector("span")?.style.color).toBe("blue");
});

it("retains normal identity checks for handlers, nested children and explicit styles", () => {
  const props = {
    inheritedStyles: { color: "red" },
    children: [<span key="child">text</span>],
    textStyle: { fontSize: 14 },
    style: { opacity: 1 },
    onPress: () => undefined,
    copyTag: "strong",
  };
  expect(inheritedTextPropsEqual(props, { ...props, inheritedStyles: { color: "red" } })).toBe(
    true,
  );
  for (const delta of [
    { children: [<span key="child">changed</span>] },
    { textStyle: { fontSize: 16 } },
    { style: { opacity: 0.5 } },
    { onPress: () => undefined },
    { copyTag: "em" },
  ])
    expect(inheritedTextPropsEqual(props, { ...props, ...delta })).toBe(false);
});

it("detects added/removed inherited properties and changed nested values", () => {
  expect(
    inheritedTextPropsEqual({ inheritedStyles: { color: undefined } }, { inheritedStyles: {} }),
  ).toBe(false);
  expect(
    inheritedTextPropsEqual(
      { inheritedStyles: { transform: [{ scale: 1 }] } },
      { inheritedStyles: { transform: [{ scale: 1 }] } },
    ),
  ).toBe(false);
  expect(
    inheritedTextPropsEqual(
      { inheritedStyles: {}, children: "text" },
      { inheritedStyles: {}, children: "text", monoSurface: true },
    ),
  ).toBe(false);
});
