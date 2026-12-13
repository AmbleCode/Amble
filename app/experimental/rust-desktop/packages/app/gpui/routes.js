// Modified by Amble Contributors. See experimental/rust-desktop/NOTICE.md.
// Use the existing route tree. Expo's transformer normally supplies this root
// through a Babel caller field; the RN desktop transformer does not.
export const ctx = require.context(
  "../src/app",
  true,
  /^(?:\.\/)(?!.*\.(?:test|spec)\.)(?!(?:(?:(?:.*\+api)|(?:\+(html|native-intent))))\.[tj]sx?$).*\.[tj]sx?$/,
);
