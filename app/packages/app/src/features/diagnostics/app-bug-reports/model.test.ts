import { expect, test, vi } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { openAppBugReport, MAX_REPORT_IMAGE, MAX_REPORT_TEXT } from "./model";
import type { ReportCapture, ReportDevice } from "./types";

const context = {
  version: 1,
  previewSession: "a".repeat(32),
  observedAt: 1000,
  build: { state: "unknown" },
};
const jpeg = new Uint8Array([255, 216, 255, 217]);
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function fixture() {
  const source: ReportCapture = {
    context: vi.fn(async () => context),
    frame: vi.fn(async () => jpeg),
    isActive: vi.fn(() => true),
  };
  const ports = {
    copyText: vi.fn(async (_text: string, _active: () => boolean) => {}),
    saveArchive: vi.fn(async (_bytes: Uint8Array, _name: string, _active: () => boolean) => {}),
  };
  const device = {
    platform: "web",
    clientVersion: "1",
    viewport: { width: 1280, height: 800 },
    token: "never-export",
    url: "https://private/?key=secret",
  } as ReportDevice;
  const model = openAppBugReport("Notes", source, device, ports);
  return { model, source, ports };
}

test("capture and reviewed ZIP contain exact session, bounded notes and only selected facts", async () => {
  const { model, source, ports } = fixture();
  model.setText("steps", "Open the app and press Save");
  model.setText("expected", "Keep my note");
  model.setText("actual", "The note disappears");
  await model.capture();
  expect(source.context).toHaveBeenCalledTimes(2);
  expect(model.getState().phase).toBe("ready");
  await model.export("zip");
  const [bytes, name] = ports.saveArchive.mock.calls[0]!;
  expect(name).toBe(`amble-app-report-${context.previewSession}.zip`);
  const files = unzipSync(bytes);
  expect(Object.keys(files).sort()).toEqual(["app.jpg", "report.json", "report.md"]);
  const report = JSON.parse(strFromU8(files["report.json"]!));
  expect(report.context).toEqual(context);
  expect(report.actual).toBe("The note disappears");
  expect(files["app.jpg"]).toEqual(jpeg);
  expect(JSON.stringify(report)).not.toMatch(
    /never-export|https:|cookie|credential|runtimeId|terminal|source/i,
  );
  model.select("includeImage", false);
  model.select("includeDevice", false);
  await model.export("zip");
  const clean = unzipSync(ports.saveArchive.mock.calls[1]![0]);
  expect(Object.keys(clean).sort()).toEqual(["report.json", "report.md"]);
  expect(JSON.parse(strFromU8(clean["report.json"]!)).device).toBeUndefined();
  await model.export("copy");
  expect(ports.copyText.mock.calls[0]![0]).toContain("Build/content revision: unknown");
  expect(ports.copyText.mock.calls[0]![0]).toContain("The note disappears");
});

test.each([undefined, { ...context, token: "secret" }, { ...context, version: 2 }])(
  "unsupported context does not capture or invent run identity %#",
  async (input) => {
    const { model, source, ports } = fixture();
    vi.mocked(source.context).mockResolvedValue(input);
    await model.capture();
    expect(model.getState().error).toBe("unsupported");
    expect(source.frame).not.toHaveBeenCalled();
    await model.export("zip");
    expect(ports.saveArchive).not.toHaveBeenCalled();
  },
);

test("a changed lease across capture preserves notes and discards mislabeled pixels", async () => {
  const { model, source, ports } = fixture();
  model.setText("actual", "Keep my edit");
  vi.mocked(source.context)
    .mockResolvedValueOnce(context)
    .mockResolvedValue({ ...context, previewSession: "b".repeat(32) });
  await model.capture();
  expect(model.getState()).toMatchObject({
    phase: "idle",
    error: "changed",
    actual: "Keep my edit",
  });
  expect(model.getState().image).toBeUndefined();
  await model.export("copy");
  expect(ports.copyText).not.toHaveBeenCalled();
});

test.each(["copy", "zip"] as const)(
  "rechecks current lease before explicit %s and preserves notes on denial",
  async (kind) => {
    const { model, source, ports } = fixture();
    await model.capture();
    model.setText("steps", "Retain these steps");
    vi.mocked(source.context).mockRejectedValue(new Error("private secret error"));
    await model.export(kind);
    expect(model.getState()).toMatchObject({
      error: "export",
      pending: false,
      steps: "Retain these steps",
    });
    expect(ports.copyText).not.toHaveBeenCalled();
    expect(ports.saveArchive).not.toHaveBeenCalled();
    expect(JSON.stringify(model.getState())).not.toContain("private secret");
  },
);

test("late capture, replacement and closed scope cannot update or export", async () => {
  const { model, source, ports } = fixture();
  const frame = deferred<Uint8Array>();
  vi.mocked(source.frame).mockReturnValue(frame.promise);
  const pending = model.capture();
  await Promise.resolve();
  model.dispose();
  frame.resolve(jpeg);
  await pending;
  expect(model.getState().context).toBeUndefined();
  await model.export("zip");
  expect(ports.saveArchive).not.toHaveBeenCalled();
});

test("a delayed export authorization cannot deliver to a retired viewer", async () => {
  const { model, source, ports } = fixture();
  await model.capture();
  const status = deferred<unknown>();
  vi.mocked(source.context).mockReturnValue(status.promise);
  const pending = model.export("zip");
  vi.mocked(source.isActive).mockReturnValue(false);
  status.resolve(context);
  await pending;
  expect(ports.saveArchive).not.toHaveBeenCalled();
});

test("concurrent export is single-flight and disposal reaches an already waiting save port", async () => {
  const { model, ports } = fixture();
  await model.capture();
  const saving = deferred<void>();
  ports.saveArchive.mockImplementation(async (_bytes, _name, active) => {
    await saving.promise;
    expect(active()).toBe(false);
  });
  const pending = model.export("zip");
  await Promise.resolve();
  await model.export("zip");
  expect(ports.saveArchive).toHaveBeenCalledOnce();
  model.dispose();
  saving.resolve();
  await pending;
  expect(model.getState().result).toBeUndefined();
});

test.each([new Uint8Array([1, 2, 3]), new Uint8Array(MAX_REPORT_IMAGE + 1)])(
  "refuses invalid/oversized frames without export",
  async (bytes) => {
    const { model, source, ports } = fixture();
    vi.mocked(source.frame).mockResolvedValue(bytes);
    await model.capture();
    expect(model.getState().error).toBe("capture");
    await model.export("zip");
    expect(ports.saveArchive).not.toHaveBeenCalled();
  },
);

test("text bounds and failed export keep user input; a new lease requires recapture", async () => {
  const { model, source, ports } = fixture();
  await model.capture();
  model.setText("steps", "x".repeat(MAX_REPORT_TEXT + 100));
  expect(model.getState().steps.length).toBe(MAX_REPORT_TEXT);
  vi.mocked(source.context).mockResolvedValue({ ...context, previewSession: "b".repeat(32) });
  await model.export("zip");
  expect(model.getState()).toMatchObject({ phase: "idle", error: "changed" });
  expect(model.getState().steps.length).toBe(MAX_REPORT_TEXT);
  expect(ports.saveArchive).not.toHaveBeenCalled();
});

test("retained unsent notes require explicit review and never overwrite current edits", () => {
  const { source, ports } = fixture();
  const previous = { steps: "previous steps", expected: "", actual: "previous problem" };
  const model = openAppBugReport(
    "App",
    source,
    { platform: "web", viewport: { width: 800, height: 600 } },
    ports,
    previous,
  );
  expect(model.getState().actual).toBe("");
  expect(model.getState().context).toBeUndefined();
  model.setText("actual", "new draft");
  model.restorePrevious();
  expect(model.getState().actual).toBe("new draft");
  model.setText("actual", "");
  model.restorePrevious();
  expect(model.getState()).toMatchObject({ ...previous, textRevision: 1 });
  expect(model.getState().previousText).toBeUndefined();
});
