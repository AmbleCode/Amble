// The existing OpenCode mark used by Amble's OpenCodeIcon, with the same painted bounds.
// Publish through the existing SVG metadata contract for opaque inherited profiles.
const openCodeProviderIconSvg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="128 96 256 320" fill="currentColor"><path d="M320 224V352H192V224H320Z" opacity="0.4"/><path fill-rule="evenodd" clip-rule="evenodd" d="M384 416H128V96H384V416ZM320 160H192V352H320V160Z"/></svg>';

export function resolveOpenCodeProfileIconSvg(profile: {
  iconSvg?: string;
  derivedFromProviderId: string | null;
}): string | undefined {
  return (
    profile.iconSvg ??
    (profile.derivedFromProviderId === "opencode" ? openCodeProviderIconSvg : undefined)
  );
}
