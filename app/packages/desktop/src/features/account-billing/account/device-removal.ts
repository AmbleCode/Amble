import { AccountDeviceRemovalSchema } from "@getpaseo/protocol/account-access";
import type { AccountStatus } from "./status.js";

const INCOMPLETE = "ACCOUNT_DEVICE_REMOVAL_INCOMPLETE";
const WARNINGS = {
  pending: {
    code: INCOMPLETE,
    message:
      "Some devices signed in with your account could not be removed from this computer. Amble is refusing them. Free up disk space, then restart Amble to finish removing them.",
  },
  unsaved: {
    code: INCOMPLETE,
    message:
      "Amble could not remove devices signed in with your account, or save that they still need removing. Free up disk space, restart Amble, then remove those devices in this computer's Devices settings.",
  },
  unconfirmed: {
    code: "ACCOUNT_DEVICE_REMOVAL_UNCONFIRMED",
    message:
      "Amble could not confirm that devices signed in with your account were removed from this computer. Restart Amble, then remove any device you do not recognize in this computer's Devices settings.",
  },
} as const;

/** Tells the owner when a sign-out or account switch may have left devices on this computer. */
export function createAccountDeviceRemovalWatch(deps: {
  localRequest(route: string): Promise<unknown>;
  report?(code: string): void;
}) {
  let state: keyof typeof WARNINGS | null = null;
  let running: Promise<void> | null = null;
  function set(next: typeof state) {
    if (next === state) return;
    state = next;
    if (next) deps.report?.(WARNINGS[next].code);
  }
  async function read() {
    try {
      const answer = AccountDeviceRemovalSchema.parse(await deps.localRequest("/device-removal"));
      if (answer.state !== "none") set(answer.state);
      // A computer that never received the request has nothing pending either.
      else if (state !== "unconfirmed") set(null);
    } catch {
      // An older or unreachable computer answers nothing; keep what is already known.
    }
  }
  function check(): Promise<void> {
    running ??= read().finally(() => {
      running = null;
    });
    return running;
  }
  return {
    check,
    /** A request to clear a binding failed, so its removal is unknown until the computer says. */
    failed(): Promise<void> {
      if (!state) set("unconfirmed");
      return check();
    },
    /** The computer completed an explicit sign-out; ask it what is left. */
    signedOut(): Promise<void> {
      if (state === "unconfirmed") set(null);
      return check();
    },
    /** A binding succeeded, which the computer only allows once its removals are done. */
    bound() {
      set(null);
    },
    annotate(status: AccountStatus): AccountStatus {
      return state ? Object.freeze({ ...status, warning: WARNINGS[state].message }) : status;
    },
  };
}
