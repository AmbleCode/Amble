const { mkdir, writeFile, readFile } = require("node:fs/promises");
const { parseEnv } = require("node:util");
const path = require("node:path");

const PUBLIC_PAIRS = [
  ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"],
  ["EXPO_PUBLIC_SUPABASE_URL", "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY"],
];
const PUBLIC_NAMES = PUBLIC_PAIRS.flat();

function selectedPublicInputs(values) {
  return Object.fromEntries(
    PUBLIC_NAMES.filter((name) => values[name] !== undefined).map((name) => [name, values[name]]),
  );
}

async function publicDevelopmentEnvironment(file, environment = process.env) {
  // Any explicit public setting selects the environment; never fill gaps from dotenv.
  if (PUBLIC_NAMES.some((name) => environment[name] !== undefined))
    return selectedPublicInputs(environment);
  try {
    const bytes = await readFile(file);
    if (bytes.length > 131072) throw new Error();
    const values = parseEnv(bytes.toString("utf8"));
    // Do not export the dotenv contents or modify process.env.
    return selectedPublicInputs(values);
  } catch (error) {
    if (error?.code === "ENOENT") return {};
  }
  // Keep dotenv parser details outside the public diagnostic.
  throw new Error("ACCOUNT_PUBLIC_CONFIG_INVALID");
}

function publicMarketplaceConfig(buildEnv = {}) {
  let selected = null;
  for (const [urlName, keyName] of PUBLIC_PAIRS) {
    if (buildEnv[urlName] === undefined && buildEnv[keyName] === undefined) continue;
    const publishableKey = buildEnv[keyName];
    if (typeof buildEnv[urlName] !== "string" || buildEnv[urlName].trim() === "")
      throw new Error("ACCOUNT_PUBLIC_CONFIG_INVALID");
    let url;
    try {
      url = new URL(buildEnv[urlName]);
    } catch {
      throw new Error("ACCOUNT_PUBLIC_CONFIG_INVALID");
    }
    if (
      url.protocol !== "https:" ||
      !/^[a-z0-9]{20}\.supabase\.co$/.test(url.hostname) ||
      url.username ||
      url.password ||
      url.port ||
      url.pathname !== "/" ||
      url.search ||
      url.hash ||
      typeof publishableKey !== "string" ||
      !/^sb_publishable_[A-Za-z0-9_-]{16,512}$/.test(publishableKey)
    ) {
      throw new Error("ACCOUNT_PUBLIC_CONFIG_INVALID");
    }
    const candidate = { url: url.origin, publishableKey };
    if (
      selected &&
      (selected.url !== candidate.url || selected.publishableKey !== candidate.publishableKey)
    )
      throw new Error("ACCOUNT_PUBLIC_CONFIG_INVALID");
    selected = candidate;
  }
  return selected;
}

async function buildMarketplaceConfig({
  directory = path.resolve(__dirname, ".."),
  environment = process.env,
} = {}) {
  const destination = path.join(directory, "dist", "marketplace-public.json");
  await mkdir(path.dirname(destination), { recursive: true });
  // A failed build must not preserve a previous deployment's public settings.
  await writeFile(destination, "null\n");
  const config = publicMarketplaceConfig(environment);
  await writeFile(destination, `${JSON.stringify(config, null, 2)}\n`);
  return config !== null;
}

module.exports = {
  publicMarketplaceConfig,
  publicAccountConfig: publicMarketplaceConfig,
  buildMarketplaceConfig,
  publicDevelopmentEnvironment,
};
if (require.main === module) {
  Promise.resolve()
    .then(async () => {
      if (process.argv.slice(2).some((arg) => arg !== "--from-root-env"))
        throw new Error("ACCOUNT_PUBLIC_CONFIG_INVALID");
      const environment = process.argv.includes("--from-root-env")
        ? await publicDevelopmentEnvironment(path.resolve(__dirname, "../../../../.env"))
        : process.env;
      return buildMarketplaceConfig({ environment });
    })
    .then((configured) => {
      console.log(
        configured
          ? "Marketplace public configuration embedded."
          : "Marketplace uses the pinned public catalog.",
      );
      return configured;
    })
    .catch(async () => {
      try {
        const directory = path.resolve(__dirname, "../dist");
        await mkdir(directory, { recursive: true });
        await writeFile(path.join(directory, "marketplace-public.json"), "null\n");
      } catch {
        /* Configuration failure remains a failed build. */
      }
      console.error(
        "ACCOUNT_PUBLIC_CONFIG_INVALID: Unable to assemble public marketplace configuration.",
      );
      process.exitCode = 1;
    });
}
