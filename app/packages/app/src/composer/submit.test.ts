// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it, vi } from "vitest";
import { submitAgentInput } from "./submit";

function createDeferredPromise<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((nextResolve, nextReject) => {
    resolve = nextResolve;
    reject = nextReject;
  });
  return {
    promise,
    resolve,
    reject,
  };
}

describe("submitAgentInput", () => {
  it("sends a forced native command verbatim during a running turn and retains it on denial", async () => {
    const message = "  /goal pause  ";
    const submitMessage = vi.fn().mockRejectedValue(new Error("denied"));
    const queueMessage = vi.fn(),
      setUserInput = vi.fn();
    expect(
      await submitAgentInput({
        message,
        attachments: [],
        canSubmit: true,
        isAgentRunning: true,
        forceSend: true,
        queueMessage,
        submitMessage,
        getDraftRevision: () => 0,
        clearDraft: vi.fn(),
        setUserInput,
        setAttachments: vi.fn(),
        setSendError: vi.fn(),
        setIsProcessing: vi.fn(),
      }),
    ).toBe("failed");
    expect(submitMessage).toHaveBeenCalledWith({ message, attachments: [] });
    expect(queueMessage).not.toHaveBeenCalled();
    expect(setUserInput).toHaveBeenLastCalledWith(message);
  });
  it.each(["never answers", "answers", "fails"])(
    "takes the text and images out of the composer at send time when the host %s",
    async (outcome) => {
      const response = createDeferredPromise<void>();
      const attachments = [{ id: "image-1" }];
      let text = "inspect",
        images = attachments;
      const clearDraft = vi.fn();
      const pending = submitAgentInput({
        message: text,
        attachments,
        canSubmit: true,
        isAgentRunning: false,
        queueMessage: vi.fn(),
        submitMessage: () => response.promise,
        getDraftRevision: () => 0,
        clearDraft,
        setUserInput: (next) => {
          text = next;
        },
        setAttachments: (next) => {
          images = next;
        },
        setSendError: vi.fn(),
        setIsProcessing: vi.fn(),
      });
      expect({ text, images }).toEqual({ text: "", images: [] });
      if (outcome === "never answers") return;
      if (outcome === "fails") response.reject(new Error("offline"));
      else response.resolve();
      expect(await pending).toBe(outcome === "fails" ? "failed" : "submitted");
      expect({ text, images }).toEqual(
        outcome === "fails" ? { text: "inspect", images: attachments } : { text: "", images: [] },
      );
    },
  );

  it("gives the message back when the queue refuses it", async () => {
    const setUserInput = vi.fn(),
      setAttachments = vi.fn();
    expect(
      await submitAgentInput({
        message: "queued",
        attachments: ["image"],
        canSubmit: true,
        isAgentRunning: true,
        queueMessage: () => false,
        submitMessage: vi.fn(),
        getDraftRevision: () => 0,
        clearDraft: vi.fn(),
        setUserInput,
        setAttachments,
        setSendError: vi.fn(),
        setIsProcessing: vi.fn(),
      }),
    ).toBe("noop");
    expect(setUserInput).toHaveBeenLastCalledWith("queued");
    expect(setAttachments).toHaveBeenLastCalledWith(["image"]);
  });

  it("generation-owned processing cleanup cannot unlock a newer submission", async () => {
    const old = createDeferredPromise<void>(),
      current = createDeferredPromise<void>();
    let generation = 1,
      processing = false;
    const start = (ownGeneration: number, result: Promise<void>) =>
      submitAgentInput({
        message: "inspect",
        attachments: ["image"],
        canSubmit: true,
        isAgentRunning: false,
        queueMessage: vi.fn(),
        submitMessage: () => result,
        getDraftRevision: () => 0,
        clearDraft: vi.fn(),
        setUserInput: vi.fn(),
        setAttachments: vi.fn(),
        setSendError: vi.fn(),
        setIsProcessing: (value) => {
          if (generation === ownGeneration) processing = value;
        },
      });
    const first = start(1, old.promise);
    generation = 2;
    const second = start(2, current.promise);
    old.resolve();
    await first;
    expect(processing).toBe(true);
    current.resolve();
    await second;
    expect(processing).toBe(false);
  });
  it.each([
    { delivery: "send", outcome: "failed" },
    { delivery: "send", outcome: "submitted" },
    { delivery: "queue", outcome: "failed" },
    { delivery: "queue", outcome: "queued" },
  ] as const)(
    "preserves edits made while a $delivery is pending ($outcome)",
    async ({ delivery, outcome }) => {
      let revision = 0;
      let text = "first message";
      let attachments = ["first.txt"];
      const setUserInput = (next: string) => {
        text = next;
        revision++;
      };
      const setAttachments = (next: string[]) => {
        attachments = next;
        revision++;
      };
      const deferred = createDeferredPromise<void>();
      const result = submitAgentInput({
        message: text,
        attachments,
        isAgentRunning: delivery === "queue",
        canSubmit: true,
        queueMessage: () => deferred.promise,
        submitMessage: () => deferred.promise,
        clearDraft: () => {
          setUserInput("");
          setAttachments([]);
        },
        setUserInput,
        setAttachments,
        getDraftRevision: () => revision,
        setSendError: vi.fn(),
        setIsProcessing: vi.fn(),
      });
      setUserInput("follow-up");
      setAttachments(["second.txt"]);
      if (outcome === "failed") deferred.reject(new Error("offline"));
      else deferred.resolve();
      expect(await result).toBe(outcome);
      expect(text).toBe("follow-up");
      expect(attachments).toEqual(["second.txt"]);
    },
  );

  it("preserves the composer before an in-flight submit resolves when requested", async () => {
    const deferred = createDeferredPromise<void>();
    const attachments = [{ id: "img-1" }];
    const queueMessage = vi.fn();
    const submitMessage = vi.fn(async () => {
      await deferred.promise;
    });
    const clearDraft = vi.fn();
    const setUserInput = vi.fn();
    const setAttachments = vi.fn();
    const setSendError = vi.fn();
    const setIsProcessing = vi.fn();

    const submitPromise = submitAgentInput({
      message: "  keep me  ",
      attachments,
      submitBehavior: "preserve-and-lock",
      isAgentRunning: false,
      canSubmit: true,
      queueMessage,
      submitMessage,
      getDraftRevision: () => 0,
      clearDraft,
      setUserInput,
      setAttachments,
      setSendError,
      setIsProcessing,
    });

    expect(queueMessage).not.toHaveBeenCalled();
    expect(submitMessage).toHaveBeenCalledWith({
      message: "keep me",
      attachments,
    });
    expect(setUserInput).not.toHaveBeenCalled();
    expect(setAttachments).not.toHaveBeenCalled();
    expect(setSendError).toHaveBeenCalledWith(null);
    expect(setIsProcessing).toHaveBeenCalledWith(true);
    expect(clearDraft).not.toHaveBeenCalled();

    deferred.resolve();

    await expect(submitPromise).resolves.toBe("submitted");
    expect(clearDraft).toHaveBeenCalledWith("sent");
  });

  it("queues while the agent is running and clears the composer immediately", async () => {
    const queueMessage = vi.fn();
    const submitMessage = vi.fn();
    const clearDraft = vi.fn();
    const setUserInput = vi.fn();
    const setAttachments = vi.fn();
    const setSendError = vi.fn();
    const setIsProcessing = vi.fn();

    await expect(
      submitAgentInput({
        message: "  queued message  ",
        attachments: [{ id: "img-1" }],
        isAgentRunning: true,
        canSubmit: true,
        queueMessage,
        submitMessage,
        getDraftRevision: () => 0,
        clearDraft,
        setUserInput,
        setAttachments,
        setSendError,
        setIsProcessing,
      }),
    ).resolves.toBe("queued");

    expect(queueMessage).toHaveBeenCalledWith({
      message: "queued message",
      attachments: [{ id: "img-1" }],
    });
    expect(submitMessage).not.toHaveBeenCalled();
    expect(setUserInput).toHaveBeenCalledWith("");
    expect(setAttachments).toHaveBeenCalledWith([]);
    expect(setSendError).toHaveBeenCalledWith(null);
    expect(setIsProcessing).not.toHaveBeenCalled();
    expect(clearDraft).toHaveBeenCalledWith("sent");
  });

  it("restores the message when submit fails", async () => {
    const submitError = new Error("No host selected");
    const queueMessage = vi.fn();
    const submitMessage = vi.fn(async () => {
      throw submitError;
    });
    const clearDraft = vi.fn();
    const setUserInput = vi.fn();
    const setAttachments = vi.fn();
    const setSendError = vi.fn();
    const setIsProcessing = vi.fn();
    const onSubmitError = vi.fn();
    const attachments = [{ id: "img-1" }];

    await expect(
      submitAgentInput({
        message: "  hello world  ",
        attachments,
        isAgentRunning: false,
        canSubmit: true,
        queueMessage,
        submitMessage,
        getDraftRevision: () => 0,
        clearDraft,
        setUserInput,
        setAttachments,
        setSendError,
        setIsProcessing,
        onSubmitError,
      }),
    ).resolves.toBe("failed");

    expect(onSubmitError).toHaveBeenCalledWith(submitError);
    expect(setUserInput).toHaveBeenLastCalledWith("hello world");
    expect(setAttachments).toHaveBeenLastCalledWith(attachments);
    expect(setSendError).toHaveBeenNthCalledWith(1, null);
    expect(setSendError).toHaveBeenNthCalledWith(2, "No host selected");
    expect(setIsProcessing).toHaveBeenNthCalledWith(1, true);
    expect(setIsProcessing).toHaveBeenNthCalledWith(2, false);
    expect(clearDraft).not.toHaveBeenCalled();
  });

  it("restores a steered active-turn draft after an ambiguous immediate-send error", async () => {
    const error = new Error("connection lost after delivery");
    const setUserInput = vi.fn();
    const setAttachments = vi.fn();
    const setSendError = vi.fn();
    const setIsProcessing = vi.fn();

    await expect(
      submitAgentInput({
        message: "  steer this turn  ",
        attachments: [{ id: "img-1" }],
        forceSend: true,
        isAgentRunning: true,
        canSubmit: true,
        queueMessage: vi.fn(),
        submitMessage: async () => {
          throw error;
        },
        getDraftRevision: () => 0,
        clearDraft: vi.fn(),
        setUserInput,
        setAttachments,
        setSendError,
        setIsProcessing,
      }),
    ).resolves.toBe("failed");

    expect(setUserInput).toHaveBeenLastCalledWith("steer this turn");
    expect(setAttachments).toHaveBeenLastCalledWith([{ id: "img-1" }]);
    expect(setSendError).toHaveBeenLastCalledWith("connection lost after delivery");
  });

  it("submits when empty submit is explicitly allowed", async () => {
    const queueMessage = vi.fn();
    const submitMessage = vi.fn(async () => {});
    const clearDraft = vi.fn();
    const setUserInput = vi.fn();
    const setAttachments = vi.fn();
    const setSendError = vi.fn();
    const setIsProcessing = vi.fn();

    await expect(
      submitAgentInput({
        message: "   ",
        attachments: [],
        allowEmptySubmit: true,
        isAgentRunning: false,
        canSubmit: true,
        queueMessage,
        submitMessage,
        getDraftRevision: () => 0,
        clearDraft,
        setUserInput,
        setAttachments,
        setSendError,
        setIsProcessing,
      }),
    ).resolves.toBe("submitted");

    expect(queueMessage).not.toHaveBeenCalled();
    expect(submitMessage).toHaveBeenCalledWith({
      message: "",
      attachments: [],
    });
    expect(clearDraft).toHaveBeenCalledWith("sent");
  });
});
