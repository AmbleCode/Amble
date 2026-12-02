import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
const ios = read("../ios/PreviewViewController.swift");
const android = read("../android/src/main/java/org/amble/preview/PreviewActivity.java");

test("iOS long press requires one touch and cancels active multi-touch updates", () => {
  const hold = read("../ios/PreviewFloatingControls.swift");
  assert.match(hold, /hold.numberOfTouchesRequired = 1/);
  assert.doesNotMatch(hold, /maximumNumberOfTouches/);
  assert.match(
    hold,
    /if gesture.state == \.began \|\| gesture.state == \.changed \{\s*guard gesture.numberOfTouches == 1 else \{ cancel\(\); return \}/,
  );
});

test("both native viewers compose the drag owner without replacing tap/menu actions", () => {
  assert.match(
    ios,
    /floatingDrag = PreviewFloatingControls\(button: floatingControls, container: view, interaction:/,
  );
  assert.match(
    ios,
    /floatingControls.addTarget\(self, action: #selector\(showControls\), for: \.touchUpInside\)/,
  );
  assert.match(android, /floatingDrag=new PreviewFloatingControls\(floatingControls,preview\)/);
  assert.match(android, /floatingControls.setOnClickListener\(v->showPreviewSettings\(\)\)/);
});

test("floating controls reserve edge gestures from the initial touch", () => {
  const dispatch = android.slice(android.indexOf("@Override public boolean dispatchTouchEvent"));
  assert.ok(dispatch.indexOf("if(floatingTouchOwned)") < dispatch.indexOf("float density="));
  assert.match(dispatch, /floatingDrag.contains\(event.getRawX\(\),event.getRawY\(\)\)/);
  assert.match(
    ios,
    /shouldReceive touch: UITouch[\s\S]*?current === floatingControls[\s\S]*?return false/,
  );
});

test("layout and lifecycle retain the scoped gesture owner", () => {
  assert.match(ios, /override func viewDidLayoutSubviews\(\)[\s\S]*?floatingDrag\?\.layout\(\)/);
  assert.match(ios, /keyboardLayoutGuide.layoutFrame.minY/);
  assert.match(ios, /if value \{ floatingDrag\?\.cancel\(\) \}/);
  assert.match(android, /floatingDrag.setBottomInset\(fitted\?0:bottom\)/);
  assert.match(android, /onStop\(\)[\s\S]*?floatingDrag.cancel\(\)/);
  assert.match(android, /shutdown\(\)\{[\s\S]*?floatingDrag.dispose\(\)/);
});
