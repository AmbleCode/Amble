/**
 * Variable names that carry credentials, matched on whole `_`-separated words. A bare trailing
 * `KEY` (optionally numbered, the rotation-pool form `DEEPSEEK_KEY_2`) counts too.
 */
const SECRET_NAME =
  /(?:^|_)(?:API_?KEY|ACCESS_?KEY|SECRET(?:_?KEY)?|TOKEN|PASSWORD|PASSWD|PASSPHRASE|CREDENTIALS?|PRIVATE_?KEY|AUTH|BEARER|COOKIES?|PAT|SIGNING_?KEY|ENCRYPTION_?KEY)(?:$|_)|(?:^|_)KEY(?:_\d+)?$/i;

export function isSecretEnvName(name: string): boolean {
  return SECRET_NAME.test(name);
}

/**
 * Environment for an MCP stdio subprocess. Ambient variables whose names look like credentials
 * are withheld; everything else (PATH, HOME, proxies, ...) is kept so existing servers keep
 * starting. Variables the server's own configuration lists are explicit grants and always pass.
 */
export function filterMcpStdioEnv(
  ambient: NodeJS.ProcessEnv,
  configured: Readonly<Record<string, string>> | undefined,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(ambient)) {
    if (value !== undefined && !isSecretEnvName(name)) result[name] = value;
  }
  return { ...result, ...configured };
}
