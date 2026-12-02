// Public OAuth identifiers only. Google client secrets stay in Supabase.
const clientIdPattern = /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/;

function googleSignInConfiguration(environment) {
  const read = (name) => {
    const value = environment[name]?.trim();
    if (!value) return undefined;
    if (!clientIdPattern.test(value)) throw new Error("ACCOUNT_OAUTH_SETUP_FAILED");
    return value;
  };
  const webClientId = read("EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID");
  const iosClientId = read("EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID");
  return webClientId ? { webClientId, ...(iosClientId ? { iosClientId } : {}) } : null;
}

module.exports = { googleSignInConfiguration };
