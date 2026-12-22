import { describe, expect, test } from "vitest";
import { defaultLookFor } from "./default-look";

describe("defaultLookFor", () => {
  test("styles a page that sets no look", () => {
    expect(defaultLookFor("<h1>Plan</h1><p>Style matters.</p>")).toContain(
      "data-amble-default-look",
    );
    expect(defaultLookFor("<script>el.style = 1</script>")).not.toBe("");
  });

  test.each([
    "<style>body{color:red}</style>",
    "<STYLE media=screen></STYLE>",
    '<link rel="stylesheet" href="a.css">',
    '<div style="color:red">a</div>',
    '<body bgcolor="#000">',
    '<font color="red">a</font>',
  ])("leaves a styled page alone: %s", (html) => {
    expect(defaultLookFor(html)).toBe("");
  });
});
