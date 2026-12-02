import { describe, expect, it, vi } from "vitest";
import { openCliToolForm } from "./tool-form-model";

describe("add CLI form", () => {
  it("submits the displayed name and prefix, and rejects arguments instead of saving an old valid value", async () => {
    const save = vi.fn(async () => {});
    const form = openCliToolForm({ name: "My Codex", command: "codex" }, save);
    form.setCommand("codex --model example");
    expect(await form.submit()).toBe(false);
    expect(form.getState().commandError).toBe(true);
    expect(save).not.toHaveBeenCalled();
    form.setCommand(" codex ");
    expect(await form.submit()).toBe(true);
    expect(save).toHaveBeenCalledWith({ name: "My Codex", command: "codex" });
  });
  it("keeps drafts after a failure and prevents concurrent saves", async () => {
    let reject: (cause: Error) => void = () => {};
    const save = vi.fn(
      () =>
        new Promise<void>((_resolve, fail) => {
          reject = fail;
        }),
    );
    const form = openCliToolForm({ name: "My CLI", command: "/opt/My CLI/tool" }, save);
    const pending = form.submit();
    expect(await form.submit()).toBe(false);
    expect(save).toHaveBeenCalledOnce();
    reject(new Error("secret"));
    expect(await pending).toBe(false);
    expect(form.getState()).toMatchObject({
      name: "My CLI",
      command: "/opt/My CLI/tool",
      pending: false,
      saveError: true,
    });
  });
  it("does not close or publish into another opened form after a late save", async () => {
    let resolve: () => void = () => {};
    const form = openCliToolForm(
      { name: "Old", command: "old" },
      () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    );
    const publish = vi.fn();
    form.subscribe(publish);
    const saving = form.submit();
    form.close();
    const calls = publish.mock.calls.length;
    resolve();
    expect(await saving).toBe(false);
    expect(publish).toHaveBeenCalledTimes(calls);
    expect(openCliToolForm({ name: "", command: "" }, async () => {}).getState()).toMatchObject({
      name: "",
      command: "",
      pending: false,
    });
  });
});
