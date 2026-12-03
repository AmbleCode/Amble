import { describe, expect, it, vi } from "vitest";
import {
  appSizeFailureMessage,
  openAppSizeForm,
  resolveAppSize,
  type AppSizeOption,
  type AppSizeResult,
} from "./app-size-model";

const portrait = {
  safeSize: { width: 390, height: 746 },
  fullSize: { width: 390, height: 844 },
};
const draft = { width: "390", height: "746" };

describe("targeted-app size requests", () => {
  it.each([
    ["360p", 640, 360],
    ["720p", 1280, 720],
    ["1080p", 1920, 1080],
    ["4k", 3840, 2160],
  ] as const)(
    "orients %s to the viewer without changing its pixel count",
    (option, width, height) => {
      expect(resolveAppSize(option, portrait, draft).size).toEqual({
        width: height,
        height: width,
      });
      expect(
        resolveAppSize(option, { ...portrait, safeSize: { width: 844, height: 390 } }, draft).size,
      ).toEqual({ width, height });
    },
  );

  it("keeps the full display and usable viewer measurements distinct", () => {
    expect(resolveAppSize("safe", portrait, draft).size).toEqual(portrait.safeSize);
    expect(resolveAppSize("full", portrait, draft).size).toEqual(portrait.fullSize);
    expect(
      resolveAppSize("safe", { ...portrait, safeSize: { width: 390.3, height: 745.7 } }, draft)
        .size,
    ).toEqual(portrait.safeSize);
  });

  it.each(["", "159", "7681", "1e3", "320.5", "-400", "Infinity", "400px"])(
    "rejects a partial or invalid custom dimension (%s)",
    (width) => {
      const resolution = resolveAppSize("custom", portrait, { ...draft, width });
      expect(resolution.size).toBeNull();
      expect(resolution.widthError).toContain("whole number from 160 to 7680");
      expect(resolution.heightError).toBeNull();
    },
  );

  it("accepts both custom bounds and validates both fields", () => {
    expect(resolveAppSize("custom", portrait, { width: "160", height: "7680" }).size).toEqual({
      width: 160,
      height: 7680,
    });
    expect(resolveAppSize("custom", portrait, { width: "7680", height: "160" }).size).toEqual({
      width: 7680,
      height: 160,
    });
    expect(resolveAppSize("custom", portrait, { width: "", height: "" })).toMatchObject({
      size: null,
      widthError: expect.any(String),
      heightError: expect.any(String),
    });
  });

  it("explains unusable live screen measurements instead of silently clamping them", () => {
    const unavailable = { ...portrait, safeSize: { width: 0, height: 0 } };
    expect(resolveAppSize("safe", unavailable, draft)).toMatchObject({
      size: null,
      unavailableReason: expect.stringContaining("Choose a preset"),
    });
  });
});

describe("app size form lifetime", () => {
  it("preserves the raw custom draft across presets and live display changes", () => {
    const model = openAppSizeForm(portrait);
    model.select("custom");
    model.setDimension("width", "420.");
    model.select("720p");
    model.applyInputs({ ...portrait, safeSize: { width: 844, height: 390 } });
    model.select("custom");
    expect(model.getState().draft).toEqual({ width: "420.", height: "746" });
    expect(model.getState().canApply).toBe(false);
    model.close();
  });

  it("submits current raw edits only, then displays the host's clamped size", async () => {
    const model = openAppSizeForm(portrait);
    const apply = vi.fn(
      async (): Promise<AppSizeResult> => ({
        status: "applied",
        width: 480,
        height: 746,
      }),
    );
    model.select("custom");
    model.setDimension("width", "420");
    model.setDimension("width", "420.");
    await model.submit("resize", apply);
    expect(apply).not.toHaveBeenCalled();
    model.setDimension("width", "420");
    await model.submit("resize", apply);
    expect(apply).toHaveBeenCalledWith({ kind: "resize", width: 420, height: 746 });
    expect(model.getState().size).toEqual({ width: 420, height: 746 });
    expect(model.getState().confirmedSize).toEqual({ width: 480, height: 746 });
    model.close();
  });

  it("blocks duplicate requests while waiting for an applied response", async () => {
    const model = openAppSizeForm(portrait);
    let resolve!: (result: AppSizeResult) => void;
    const apply = vi.fn(
      () =>
        new Promise<AppSizeResult>((done) => {
          resolve = done;
        }),
    );
    const pending = model.submit("resize", apply);
    expect(model.getState()).toMatchObject({
      pending: "resize",
      canApply: false,
      canRestore: false,
    });
    await model.submit("restore", apply);
    expect(apply).toHaveBeenCalledTimes(1);
    resolve({ status: "applied", width: 390, height: 746 });
    await pending;
    expect(model.getState().canApply).toBe(true);
    model.close();
  });

  it.each([
    ["STREAM_RESIZE_UNSUPPORTED", "does not support"],
    ["STREAM_RESIZE_BUSY", "close the other view"],
    ["STREAM_RESIZE_FAILED", "could not confirm"],
    ["STREAM_RESIZE_CHANGED", "window changed"],
    ["STREAM_INPUT_DENIED", "Unlock the computer"],
    ["STREAM_REVOKED", "session ended"],
    ["STREAM_UNAVAILABLE", "unavailable"],
  ])("maps %s to fixed safe feedback without a confirmation", async (code, text) => {
    const model = openAppSizeForm(portrait);
    await model.submit("resize", async () => ({ status: "denied", code }));
    expect(model.getState().error).toContain(text);
    expect(model.getState().confirmedSize).toBeNull();
    model.close();
  });

  it("does not expose unknown codes or thrown errors", async () => {
    expect(appSizeFailureMessage("C:\\secret-file.txt")).not.toContain("secret-file");
    const model = openAppSizeForm(portrait);
    await model.submit("resize", async () => {
      throw new Error("private host data");
    });
    expect(model.getState().error).toBe(appSizeFailureMessage("STREAM_RESIZE_FAILED"));
    expect(model.getState().confirmedSize).toBeNull();
    model.close();
  });

  it.each(["resize", "restore"] as const)("disabled authority blocks %s", async (kind) => {
    const model = openAppSizeForm({ ...portrait, disabledReason: "View-only access" });
    const apply = vi.fn();
    await model.submit(kind, apply);
    expect(apply).not.toHaveBeenCalled();
    expect(model.getState()).toMatchObject({ canApply: false, canRestore: false });
    model.close();
  });

  it("restores independently of an unfinished custom draft", async () => {
    const model = openAppSizeForm(portrait);
    model.select("custom");
    model.setDimension("width", "");
    const apply = vi.fn(
      async (): Promise<AppSizeResult> => ({
        status: "applied",
        width: 1280,
        height: 900,
      }),
    );
    await model.submit("restore", apply);
    expect(apply).toHaveBeenCalledWith({ kind: "restore" });
    expect(model.getState().confirmedKind).toBe("restore");
    model.close();
  });

  it.each(["close", "permission"] as const)("ignores a late response after %s", async (stop) => {
    const model = openAppSizeForm(portrait);
    let resolve!: (result: AppSizeResult) => void;
    const pending = model.submit(
      "resize",
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    if (stop === "close") model.close();
    else model.applyInputs({ ...portrait, disabledReason: "View-only access" });
    resolve({ status: "applied", width: 390, height: 746 });
    await pending;
    expect(model.getState().confirmedSize).toBeNull();
    model.close();
  });

  it("does not request a size when initialized, selected, or given new dimensions", () => {
    const model = openAppSizeForm(portrait);
    for (const option of ["360p", "full", "safe", "custom"] satisfies AppSizeOption[]) {
      model.select(option);
      expect(model.getState().pending).toBeNull();
      expect(model.getState().confirmedSize).toBeNull();
    }
    model.close();
  });
});
