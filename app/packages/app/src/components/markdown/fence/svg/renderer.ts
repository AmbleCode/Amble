import type { ReactElement } from "react";
import type { CodeFenceRenderer } from "../registry";
import { svgPicture } from "./picture-source";

/** An svg fence leaves the code block only once it can be drawn; until then it stays text. */
export function createSvgCodeFenceRenderer(
  draw: (code: string) => ReactElement,
): CodeFenceRenderer {
  return {
    languages: ["svg"],
    priority: "builtin",
    render: ({ code }) => (svgPicture(code) ? draw(code) : null),
  };
}
