import { CloudBuildError, CLOUD_BUILD_CODES } from "./errors.js";

// High-confidence credential signatures supplement path denial. This is not a
// promise that every possible embedded application secret can be detected.
const CREDENTIAL =
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----|\bAKIA[A-Z0-9]{16}\b|\bgh[pousr]_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}\b|\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{32,}\b|\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/[^\s/:]+:[^\s/@]+@/;
export function assertCloudBuildEgress(bytes: Uint8Array): void {
  if (CREDENTIAL.test(Buffer.from(bytes).toString("utf8")))
    throw new CloudBuildError(CLOUD_BUILD_CODES.OUTPUT_DENIED);
}

export function assertCloudRuntimeArguments(args: readonly string[]): void {
  if (
    args.some((arg) =>
      /(?:--?(?:password|token|secret|api[-_]?key)(?:=|\s|$)|:\/\/[^/\s]+:[^/@]+@)/i.test(arg),
    )
  )
    throw new CloudBuildError(CLOUD_BUILD_CODES.OUTPUT_DENIED);
}
