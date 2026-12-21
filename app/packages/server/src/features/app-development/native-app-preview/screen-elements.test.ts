import { expect, test } from "vitest";
import { iosSnapshot, parseAndroidHierarchy } from "./screen-elements.js";

const xml = `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">
<node index="0" text="" resource-id="" class="android.widget.FrameLayout" content-desc="" clickable="false" enabled="true" focused="false" bounds="[0,0][1080,2400]">
<node index="0" text="Sign &amp; go" resource-id="app:id/go" class="android.widget.Button" content-desc="" clickable="true" enabled="true" focused="false" bounds="[100,200][300,280]" />
<node index="1" text="" resource-id="app:id/email" class="android.widget.EditText" content-desc="" clickable="true" enabled="true" focused="true" bounds="[0,400][1080,500]" />
<node index="2" text="" resource-id="" class="android.view.View" content-desc="" clickable="false" enabled="true" focused="false" bounds="[0,600][10,610]" />
</node></hierarchy>`;

test("android: keeps named or actionable nodes with their center and screen size", () => {
  const snapshot = parseAndroidHierarchy(xml);
  expect(snapshot.width).toBe(1080);
  expect(snapshot.height).toBe(2400);
  expect(snapshot.elements.map((e) => e.label ?? e.id)).toEqual(["Sign & go", "app:id/email"]);
  expect(snapshot.elements[0]).toMatchObject({ ref: 0, x: 200, y: 240, interactive: true });
  expect(snapshot.elements[1]).toMatchObject({ ref: 1, focused: true });
});

test("ios: scales points to screenshot pixels and drops bad frames", () => {
  const snapshot = iosSnapshot(
    {
      width: 100,
      height: 200,
      elements: [
        { type: 9, label: "Go\nnow", x: 10, y: 20, w: 20, h: 10, interactive: true },
        { type: 9, label: "Offscreen", x: -120, y: 20, w: 20, h: 10 },
        { role: "Other", x: 0, y: 0, w: 0, h: 0 },
      ],
    },
    { width: 300, height: 600 },
  );
  expect(snapshot.elements).toEqual([
    expect.objectContaining({
      ref: 0,
      role: "Button",
      label: "Go now",
      x: 60,
      y: 75,
      width: 60,
      height: 30,
    }),
  ]);
});
