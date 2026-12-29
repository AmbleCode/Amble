import type { PhoneAppOperation, PhoneAppState } from "@getpaseo/protocol/phone-app";
import { checkAddress, publicAppAddress } from "./address.js";
import { createPhoneStore } from "./phones.js";
import { applyPhonePlan, planPhoneApp, renderIcon } from "./project.js";

const CHECK_MESSAGES = {
  open: "The address opens without signing in. Scan the code with your phone.",
  sign_in:
    "This address asks for a sign-in, so your phone may not open it. Use your project's main address from the host's dashboard.",
  not_ready:
    "The address answered, but this app's phone files are not there. Publish again, then check.",
  unreachable: "Amble could not reach the address. Check it, or try again in a minute.",
};

export interface PhoneAppDeps {
  home: string;
  install(cwd: string, packageName: string): Promise<boolean>;
  assertAllowed(): void;
  request?: typeof fetch;
  icon?: typeof renderIcon;
  store?: typeof createPhoneStore;
}

export async function runPhoneApp(
  deps: PhoneAppDeps,
  cwd: string,
  operation: PhoneAppOperation,
): Promise<{ message: string; state: PhoneAppState }> {
  deps.assertAllowed();
  const store = await (deps.store ?? createPhoneStore)({ home: deps.home, cwd });
  const publicKey = await store.publicKey();
  let message = "";
  let check: PhoneAppState["check"];

  if (operation.action === "apply") {
    const plan = await planPhoneApp(cwd, publicKey);
    if (plan.planId !== operation.planId)
      throw new Error("The project changed since you reviewed it. Check the list again.");
    await applyPhonePlan(cwd, plan, {
      install: (packageName) => deps.install(cwd, packageName),
      assertAllowed: deps.assertAllowed,
      ...(deps.icon ? { icon: deps.icon } : {}),
    });
    message = "Your app is ready for phones. Publish it next.";
  } else if (operation.action === "check_address") {
    const address = publicAppAddress(operation.url);
    if (!address) throw new Error("Enter the app's public https address.");
    deps.assertAllowed();
    check = await checkAddress(address, deps.request);
    await store.setAddress(address);
    message = CHECK_MESSAGES[check];
  } else if (operation.action === "add_phone") {
    await store.add(operation.code, operation.label);
    message = "Phone added. Send a test notification.";
  } else if (operation.action === "remove_phone") {
    await store.remove(operation.id);
  } else if (operation.action === "send") {
    deps.assertAllowed();
    const sent = await store.send(operation.title, operation.body);
    message = `Sent to ${sent.delivered} of ${sent.total} phones.`;
    if (sent.removed)
      message += ` ${sent.removed} no longer accept notifications and were removed.`;
  }

  const plan = await planPhoneApp(cwd, publicKey);
  const saved = await store.load();
  return {
    message,
    state: {
      kind: plan.kind,
      ready: plan.ready,
      ...(plan.problem ? { problem: plan.problem } : {}),
      changes: [
        ...(plan.install ? [`Install ${plan.install} with npm (development dependency)`] : []),
        ...plan.writes.map((file) => `Write ${file.path}`),
        ...plan.icons.map((path) => `Create ${path}`),
      ],
      planId: plan.planId,
      ...(saved.address ? { address: saved.address } : {}),
      ...(check ? { check } : {}),
      phones: saved.phones.map(({ id, label, addedAt }) => ({ id, label, addedAt })),
    },
  };
}
