import { describe, expect, it, vi } from "vitest";

// css.tsx takes this helper from the package root, which unit tests stub.
vi.mock("react-native-svg", () => ({ camelCase: (name: string) => name }));

// Unit tests can only load the library's source. A literal import would put that source into the
// app's typecheck, so the path is a value and the type comes from the public entry.
const SOURCE = "../../node_modules/react-native-svg/src/css/css";
const { inlineStyles } = (await import(/* @vite-ignore */ SOURCE)) as Pick<
  typeof import("react-native-svg/css"),
  "inlineStyles"
>;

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
