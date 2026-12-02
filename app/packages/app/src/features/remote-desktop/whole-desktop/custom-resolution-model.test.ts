import { expect, test, vi } from "vitest";
import {
  STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
  STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS,
} from "@getpaseo/protocol/whole-desktop";
import { openCustomResolutionModel } from "./custom-resolution-model";

const open = () =>
  openCustomResolutionModel({
    width: 390,
    height: 844,
    capability: STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
  });

test.each([30, 60, 75, 120, 144, 165, 240])(
  "custom refresh %s Hz is submitted exactly after negotiation",
  (refreshHz) => {
    const model = open();
    model.setRefreshCapability(STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS);
    model.setRefresh(String(refreshHz));
    expect(model.getSubmission()).toMatchObject({ kind: "custom", refreshHz });
  },
);
test.each(["", "29", "241", "60.5", "6e1", "-60", " 60", "60Hz"])(
  "invalid refresh %s never submits an older valid value",
  (value) => {
    const model = open();
    model.setRefreshCapability(STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS);
    model.setRefresh(value);
    expect(model.getState().refreshError).toBeTruthy();
    expect(model.getSubmission()).toBeNull();
  },
);
test("refresh negotiation loss retains the draft and denies it until restored", () => {
  const model = open();
  model.setRefresh("144");
  expect(model.getSubmission()).toBeNull();
  model.setRefreshCapability(STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS);
  expect(model.getSubmission()?.refreshHz).toBe(144);
  model.setRefreshCapability(undefined);
  expect(model.getState()).toMatchObject({ refreshHz: "144", refreshEditable: false, mode: null });
});
test("submission reads the raw refresh editing snapshot", () => {
  const model = open();
  model.setRefreshCapability(STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS);
  model.attachEditingSnapshot(() => ({ width: "390", height: "844", refreshHz: "14e" }));
  expect(model.getSubmission()).toBeNull();
  expect(model.getState().refreshHz).toBe("14e");
});
test("seeds an exact portrait device size", () => {
  expect(open().getState().mode).toEqual({
    kind: "custom",
    width: 390,
    height: 844,
    refreshHz: 60,
  });
});
test.each(["", "39", "390.5", "3e2", "-390", "390px", " 390", "Infinity", "99999999999999999"])(
  "invalid width %s cannot reuse the previous valid resolution",
  (value) => {
    const model = open();
    model.setWidth(value);
    expect(model.getState().width).toBe(value);
    expect(model.getState().mode).toBeNull();
    expect(model.getState().widthError).toBeTruthy();
  },
);
test("capability loss and narrower limits preserve drafts and reject submission", () => {
  const model = open();
  model.setHeight("2400");
  model.setCapability(undefined);
  expect(model.getState()).toMatchObject({ height: "2400", activated: true, mode: null });
  model.setCapability({ ...STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS, maxHeight: 2000 });
  expect(model.getState().heightError).toBeTruthy();
  model.setCapability(STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS);
  expect(model.getState().mode?.height).toBe(2400);
});
test("rejects the pixel budget independently of dimension bounds", () => {
  const model = open();
  model.setWidth("7680");
  model.setHeight("7680");
  expect(model.getState()).toMatchObject({ widthError: null, heightError: null, mode: null });
  expect(model.getState().error).toContain("pixels");
});
test("orientation swaps raw values and advances only programmatic editing revision", () => {
  const model = open();
  model.orient("landscape");
  expect(model.getState()).toMatchObject({ width: "844", height: "390", revision: 1 });
  model.setWidth("900");
  expect(model.getState().revision).toBe(1);
  model.orient("portrait");
  expect(model.getState()).toMatchObject({ width: "390", height: "900", revision: 2 });
});
test("presets explicitly replace fields and closed models stop publishing", () => {
  const model = open();
  const changed = vi.fn();
  model.subscribe(changed);
  model.setDimensions(2560, 1440);
  expect(model.getState().mode).toMatchObject({ width: 2560, height: 1440 });
  expect(changed).toHaveBeenCalledOnce();
  model.close();
  model.setWidth("320");
  expect(changed).toHaveBeenCalledOnce();
});
test("submission reads the visible editing snapshot and cannot submit an older valid width", () => {
  const model = open();
  const detach = model.attachEditingSnapshot(() => ({ width: "39e", height: "844" }));
  expect(model.getSubmission()).toBeNull();
  expect(model.getState().width).toBe("39e");
  detach();
  model.setWidth("393");
  expect(model.getSubmission()).toMatchObject({ width: 393 });
});
