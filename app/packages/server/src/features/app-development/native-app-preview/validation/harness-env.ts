import { nativeToolEnvironment } from "../environment.js";

/**
 * Environment for every process the harness starts on behalf of a downloaded project. It is the
 * preview's own tool allowlist, so no Amble, Amble, Paseo, cloud or token variable can reach
 * downloaded code, plus switches that stop git and package managers from prompting or running
 * lifecycle scripts.
 */
export function harnessChildEnvironment(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return {
    ...nativeToolEnvironment(source),
    CI: "1",
    GIT_TERMINAL_PROMPT: "0",
    GIT_LFS_SKIP_SMUDGE: "1",
    npm_config_ignore_scripts: "true",
    npm_config_audit: "false",
    npm_config_fund: "false",
    COREPACK_ENABLE_DOWNLOAD_PROMPT: "0",
    YARN_ENABLE_SCRIPTS: "false",
  };
}

/** Removes everything the preview would not hand a build from the current process, in place. */
export function scrubProcessEnvironment(environment: NodeJS.ProcessEnv): string[] {
  const keep = nativeToolEnvironment(environment);
  const removed: string[] = [];
  for (const name of Object.keys(environment)) {
    if (!(name in keep)) {
      removed.push(name);
      delete environment[name];
    }
  }
  return removed;
}

const SECRET_NAME = /(TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|API_?KEY|PRIVATE|SESSION|COOKIE)/iu;
const PRODUCT_PREFIX = /^(AMBLE|AMBLE|PASEO)_/u;

/** Names that must never appear in a child environment. Used by the harness self-check. */
export function forbiddenEnvironmentNames(environment: NodeJS.ProcessEnv): string[] {
  return Object.keys(environment).filter(
    (name) =>
      PRODUCT_PREFIX.test(name) ||
      SECRET_NAME.test(name) ||
      /^(AWS|AZURE|GOOGLE|GCP|GCLOUD|GITHUB|GH|NPM|ANTHROPIC|OPENAI|CLAUDE)_/u.test(name),
  );
}
