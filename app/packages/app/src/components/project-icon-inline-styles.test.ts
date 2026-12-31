import { describe, expect, it, vi } from "vitest";
import { inlineStyles } from "../../node_modules/react-native-svg/src/css/css";

// css.tsx takes this helper from the package root, which unit tests stub.
vi.mock("react-native-svg", () => ({ camelCase: (name: string) => name }));

const rect = (props: Record<string, unknown>) => ({ tag: "rect", props, children: [] });

describe("SVG project icon styles", () => {
  it("applies a stylesheet's selectors to the elements they match", () => {
    const first = rect({ class: "brand" });
    const second = rect({ id: "plain" });
    const style = {
      tag: "style",
      props: {},
      children: [".brand{fill:red} svg > #plain{fill:blue}"],
    };
    const document = { tag: "svg", props: {}, children: [style, first, second] };
    for (const child of document.children) Object.assign(child, { parent: document });

    inlineStyles(document as never);

    expect(first.props.style).toEqual({ fill: "red" });
    expect(second.props.style).toEqual({ fill: "blue" });
  });
});
