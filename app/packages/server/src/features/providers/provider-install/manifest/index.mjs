/** Use the same reviewed manifest for lock generation, auditing and npm ci. */
export function createProviderInstallManifest(lock, recipe) {
  const parsed = JSON.parse(lock);
  const root = parsed.packages?.[""];
  const dependencies = root?.dependencies;
  if (
    !root ||
    !dependencies ||
    Object.keys(dependencies).length !== Object.keys(recipe.dependencies).length ||
    Object.entries(recipe.dependencies).some(([name, version]) => dependencies[name] !== version) ||
    parsed.packages[`node_modules/${recipe.package}`]?.version !== recipe.version
  ) {
    throw new Error("PROVIDER_INSTALL_FAILED");
  }
  const manifestRoot = { ...root };
  delete manifestRoot.allowScripts;
  return {
    ...manifestRoot,
    private: true,
    // npm's lock root omits overrides; root-workspace overrides never reach this install.
    ...("overrides" in recipe ? { overrides: recipe.overrides } : {}),
  };
}
