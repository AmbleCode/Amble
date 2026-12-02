// Amble lists and installs registry plugins that are published under MIT or Apache-2.0, or that
// declare no license at all (many plugins never added one, and people can still grab them). A plugin
// that declares some other license, such as GPL, is hidden and cannot be installed by ID.
const PERMISSIVE = new Set(["mit", "apache-2.0"]);

/** True for an SPDX id of MIT or Apache-2.0, or an `OR` choice made only of those. */
export function isPermissiveLicense(license: string | undefined | null): boolean {
  if (!license) return false;
  const expression = license.trim().replace(/^\(\s*|\s*\)$/g, "");
  if (!expression || /[()]/.test(expression)) return false;
  const alternatives = expression.split(/\s+OR\s+/i);
  return alternatives.every((id) => PERMISSIVE.has(id.trim().toLowerCase()));
}

const NO_LICENSE = new Set(["", "none", "unlicensed", "no license", "noassertion", "unknown"]);

/** True when a plugin declares no license at all. An explicit non-permissive license is not this. */
export function declaresNoLicense(license: string | undefined | null): boolean {
  return !license || NO_LICENSE.has(license.trim().toLowerCase());
}

/** Whether the gallery may list and install a plugin: permissive, or no license declared. */
export function isListableLicense(license: string | undefined | null): boolean {
  return declaresNoLicense(license) || isPermissiveLicense(license);
}
