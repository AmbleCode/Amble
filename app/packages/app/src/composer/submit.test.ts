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
      acceptDraft = vi.fn(),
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
        acceptDraft,
        clearDraft: vi.fn(),
        setUserInput,
        setAttachments: vi.fn(),
        setSendError: vi.fn(),
        setIsProcessing: vi.fn(),
      }),
    ).toBe("failed");
    expect(submitMessage).toHaveBeenCalledWith({ message, attachments: [] });
    expect(queueMessage).not.toHaveBeenCalled();
    expect(acceptDraft).not.toHaveBeenCalled();
    expect(setUserInput).not.toHaveBeenCalled();
  });
  it("consumes the accepted snapshot even when the visible conversation changed", async () => {
    const response = createDeferredPromise<void>();
    const acceptDraft = vi.fn();
    const clearDraft = vi.fn();
    const pending = submitAgentInput({
      message: "submitted text",
      attachments: ["submitted image"],
      canSubmit: true,
      isAgentRunning: false,
      isCurrent: () => false,
      acceptDraft,
      queueMessage: vi.fn(),
      submitMessage: () => response.promise,
      clearDraft,
      setUserInput: vi.fn(),
      setAttachments: vi.fn(),
      setSendError: vi.fn(),
      setIsProcessing: vi.fn(),
    });
    response.resolve();
    expect(await pending).toBe("submitted");
    expect(acceptDraft).toHaveBeenCalledOnce();
    expect(clearDraft).not.toHaveBeenCalled();
  });

  it("does not clear or report acceptance when queue insertion refuses the message", async () => {
    const acceptDraft = vi.fn(),
      setUserInput = vi.fn();
    expect(
      await submitAgentInput({
        message: "queued",
        attachments: ["image"],
        canSubmit: true,
        isAgentRunning: true,
        queueMessage: () => false,
        submitMessage: vi.fn(),
        acceptDraft,
        clearDraft: vi.fn(),
        setUserInput,
        setAttachments: vi.fn(),
        setSendError: vi.fn(),
        setIsProcessing: vi.fn(),
      }),
    ).toBe("noop");
    expect(acceptDraft).not.toHaveBeenCalled();
    expect(setUserInput).not.toHaveBeenCalled();
  });
  it.each(["accepted", "denied", "unknown"])(
    "keeps an image draft until its %s acknowledgement",
    async (outcome) => {
      const response = createDeferredPromise<void>();
      const attachments = [{ id: "image-1" }];
      let text = "inspect",
        images = attachments;
      const clearDraft = vi.fn(),
        onAccepted = vi.fn();
      const pending = submitAgentInput({
        message: text,
        attachments,
        canSubmit: true,
        isAgentRunning: false,
        preserveUntilAccepted: true,
        queueMessage: vi.fn(),
        submitMessage: () => response.promise,
        clearDraft,
        onAccepted,
        setUserInput: (next) => {
          text = next;
        },
        setAttachments: (next) => {
          images = next;
        },
        setSendError: vi.fn(),
        setIsProcessing: vi.fn(),
      });
      expect(text).toBe("inspect");
      expect(images).toBe(attachments);
      expect(clearDraft).not.toHaveBeenCalled();
      if (outcome === "accepted") response.resolve();
      else response.reject(new Error(outcome));
      expect(await pending).toBe(outcome === "accepted" ? "submitted" : "failed");
      expect(text).toBe(outcome === "accepted" ? "" : "inspect");
      expect(clearDraft).toHaveBeenCalledTimes(outcome === "accepted" ? 1 : 0);
      expect(onAccepted).toHaveBeenCalledTimes(outcome === "accepted" ? 1 : 0);
    },
  );
  it.each(["accepted", "rejected"])(
    "late %s cannot clear a replacement draft and releases processing",
    async (outcome) => {
      const response = createDeferredPromise<void>();
      let current = true;
      const clearDraft = vi.fn(),
        setUserInput = vi.fn(),
        setAttachments = vi.fn(),
        setIsProcessing = vi.fn();
      const pending = submitAgentInput({
        message: "inspect",
        attachments: ["image"],
        canSubmit: true,
        isAgentRunning: false,
        preserveUntilAccepted: true,
        isCurrent: () => current,
        queueMessage: vi.fn(),
        submitMessage: () => response.promise,
        clearDraft,
        setUserInput,
        setAttachments,
        setSendError: vi.fn(),
        setIsProcessing,
      });
      current = false;
      if (outcome === "accepted") response.resolve();
      else response.reject(new Error("late rejection"));
      expect(await pending).toBe(outcome === "accepted" ? "submitted" : "failed");
      expect(clearDraft).not.toHaveBeenCalled();
      expect(setUserInput).not.toHaveBeenCalled();
      expect(setAttachments).not.toHaveBeenCalled();
      expect(setIsProcessing).toHaveBeenNthCalledWith(1, true);
      expect(setIsProcessing).toHaveBeenLastCalledWith(false);
    },
  );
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
        preserveUntilAccepted: true,
        isCurrent: () => generation === ownGeneration,
        queueMessage: vi.fn(),
        submitMessage: () => result,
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
  it("clears the composer only after an in-flight submit is accepted", async () => {
    const deferred = createDeferredPromise<void>();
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
      message: "  hello world  ",
      attachments: [],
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
      message: "hello world",
      attachments: [],
    });
    expect(setUserInput).not.toHaveBeenCalled();
    expect(setAttachments).not.toHaveBeenCalled();
    expect(setSendError).toHaveBeenCalledWith(null);
    expect(setIsProcessing).toHaveBeenCalledWith(true);
    expect(clearDraft).not.toHaveBeenCalled();

    deferred.resolve();

    await expect(submitPromise).resolves.toBe("submitted");
    expect(clearDraft).toHaveBeenCalledWith("sent");
    expect(setUserInput).toHaveBeenCalledWith("");
    expect(setAttachments).toHaveBeenCalledWith([]);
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
    expect(setSendError).not.toHaveBeenCalled();
    expect(setIsProcessing).not.toHaveBeenCalled();
    expect(clearDraft).not.toHaveBeenCalled();
  });

  it("keeps the original composer untouched when submit fails", async () => {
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
    expect(setUserInput).not.toHaveBeenCalled();
    expect(setAttachments).not.toHaveBeenCalled();
    expect(setSendError).toHaveBeenNthCalledWith(1, null);
    expect(setSendError).toHaveBeenNthCalledWith(2, "No host selected");
    expect(setIsProcessing).toHaveBeenNthCalledWith(1, true);
    expect(setIsProcessing).toHaveBeenNthCalledWith(2, false);
    expect(clearDraft).not.toHaveBeenCalled();
  });

  it("keeps a steered active-turn draft after an ambiguous immediate-send error", async () => {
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

    expect(setUserInput).not.toHaveBeenCalled();
    expect(setAttachments).not.toHaveBeenCalled();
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
