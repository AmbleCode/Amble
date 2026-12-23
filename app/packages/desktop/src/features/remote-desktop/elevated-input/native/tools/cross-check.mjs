// The other direction of the vector check: bytes produced by the native code must be accepted
// by the TypeScript reference. Run: node tools/cross-check.mjs <path to elevated-input-test.exe>
import { execFileSync } from "node:child_process";
import { fixedChallenge, fixedKey, importPrivate, loadReference } from "./reference.mjs";

const exe = process.argv[2];
if (!exe) throw new Error("usage: cross-check.mjs <elevated-input-test.exe>");
const { crypto } = await loadReference();
const native = JSON.parse(execFileSync(exe, ["--interop"], { encoding: "utf8" }));
const bytes = (hex) => new Uint8Array(Buffer.from(hex, "hex"));

const deviceKey = fixedKey("device identity");
const serviceKey = fixedKey("service identity");
const deviceEph = fixedKey("device ephemeral");
const serviceEph = fixedKey("service ephemeral");
const values = {
  deviceKey: deviceKey.pub,
  serviceKey: serviceKey.pub,
  deviceEphemeral: deviceEph.pub,
  serviceEphemeral: serviceEph.pub,
  challenge: fixedChallenge(),
};

const results = {
  deviceSignature: await crypto.verifyElevatedTranscript(
    deviceKey.pub,
    "device",
    values,
    bytes(native.signatureDevice),
  ),
  serviceSignature: await crypto.verifyElevatedTranscript(
    serviceKey.pub,
    "service",
    values,
    bytes(native.signatureService),
  ),
  deviceSignatureNotAsService: !(await crypto.verifyElevatedTranscript(
    deviceKey.pub,
    "service",
    values,
    bytes(native.signatureDevice),
  )),
};
const key = await crypto.deriveElevatedSessionKey(
  await importPrivate(deviceEph, ["deriveBits"], { name: "ECDH" }),
  serviceEph.pub,
  values,
);
const opened = await crypto.openElevatedInput(
  key,
  "to-service",
  76,
  native.counter,
  bytes(native.sealed),
);
results.sealedOpens = opened !== null && Buffer.from(opened).toString("hex") === native.plaintext;
const sasOpened = await crypto.openElevatedInput(
  key,
  "to-service",
  77,
  native.sasCounter,
  bytes(native.sasSealed),
);
// The secure attention event is the exact bytes the TypeScript viewer produces.
results.sasOpens =
  sasOpened !== null &&
  Buffer.from(sasOpened).toString("hex") === native.sasPlaintext &&
  Buffer.from(native.sasPlaintext, "hex").toString("utf8") === '{"kind":"sas"}';
results.replayRejected =
  (await crypto.openElevatedInput(
    key,
    "to-service",
    native.counter,
    native.counter,
    bytes(native.sealed),
  )) === null;
results.wrongDirectionRejected =
  (await crypto.openElevatedInput(key, "to-device", 76, native.counter, bytes(native.sealed))) ===
  null;
console.log(results);
if (!Object.values(results).every(Boolean)) {
  console.error("CROSS-CHECK FAILED");
  process.exit(1);
}
console.log("cross-check ok");
