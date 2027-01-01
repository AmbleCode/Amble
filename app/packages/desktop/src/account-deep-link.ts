/**
 * Recognize the account-return deep link the sign-in browser page hands back to
 * Amble. The page is served by the temporary loopback receiver, so the link
 * carries no credential, identity or code: it only raises the running app window.
 * Amble registers the `lyre` / `amble` / `amble-foundation` / `lyre-foundation` schemes (electron-builder.yml),
 * so the OS delivers this link to the already-running app. Windows adds a slash before `#`.
 */
const MAX_LINK_LENGTH = 256;

const ACCOUNT_RETURN_DEEP_LINK =
  /^(lyre|amble|amble-foundation|lyre-foundation):\/\/account\/?#signed-in$/;

/** True only for the bounded account-return link; every other URL is refused. */
export function isAccountReturnDeepLink(input: string): boolean {
  return (
    typeof input === "string" &&
    input.length <= MAX_LINK_LENGTH &&
    ACCOUNT_RETURN_DEEP_LINK.test(input)
  );
}

/** True when an Electron launch argument is the account-return link. */
export function hasAccountReturnDeepLink(argv: readonly string[]): boolean {
  return argv.some((arg) => isAccountReturnDeepLink(arg));
}
