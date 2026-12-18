"use strict";

// Windows code signing is opt-in and driven entirely by the environment.
//
// A release with no signing variables resolves to "none" and keeps the unsigned
// build that ships today. A release with a complete signing configuration signs
// inside electron-builder and fails the build if signing did not happen. A
// partial configuration fails loudly instead of quietly shipping unsigned.
//
// Every value here is supplied by the release workflow from repository
// variables and secrets; this module never reads a file or a key store.

const AZURE_KEYS = [
  "AMBLE_AZURE_SIGNING_ENDPOINT",
  "AMBLE_AZURE_SIGNING_ACCOUNT",
  "AMBLE_AZURE_SIGNING_PROFILE",
  "AMBLE_AZURE_TENANT_ID",
  "AMBLE_AZURE_CLIENT_ID",
  "AMBLE_AZURE_CLIENT_SECRET",
];

// GitHub Actions signs with its OIDC federated identity (azure/login) and holds
// no client secret. That path is selected explicitly, never inferred from a
// missing secret.
function azureUsesOidc(env) {
  const auth = present(env, "AMBLE_AZURE_AUTH");
  if (auth === undefined) return false;
  if (auth !== "oidc") throw new Error('AMBLE_AZURE_AUTH must be "oidc" or unset.');
  if (present(env, "AMBLE_AZURE_CLIENT_SECRET") !== undefined) {
    throw new Error("Azure OIDC signing does not use AMBLE_AZURE_CLIENT_SECRET; remove it.");
  }
  return true;
}

function present(env, name) {
  const value = env?.[name];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

function anyPresent(env, names) {
  return names.filter((name) => present(env, name) !== undefined);
}

function configuredMode(env) {
  const selected = [];
  if (anyPresent(env, AZURE_KEYS).length > 0) selected.push("azure");
  if (anyPresent(env, ["AMBLE_WINDOWS_CERT_SHA1", "AMBLE_WINDOWS_CERT_SUBJECT_NAME"]).length > 0)
    selected.push("store");
  if (anyPresent(env, ["WIN_CSC_LINK", "WIN_CSC_KEY_PASSWORD"]).length > 0) selected.push("pfx");
  if (anyPresent(env, ["SIGNPATH_API_TOKEN", "SIGNPATH_ORGANIZATION_ID"]).length > 0)
    selected.push("signpath");
  if (selected.length > 1) {
    throw new Error(
      `Configure exactly one Windows signing mode; found ${selected.join(", ")}. Remove the unused credentials.`,
    );
  }
  return selected[0] ?? "none";
}

function requireAll(env, names, mode) {
  const missing = names.filter((name) => present(env, name) === undefined);
  if (missing.length > 0) {
    throw new Error(
      `Windows signing mode "${mode}" is incomplete; set ${missing.join(", ")} or remove the signing configuration.`,
    );
  }
}

/**
 * Resolve the signing mode and the values electron-builder needs.
 *
 * `native` is true when electron-builder signs the app and the installer in the
 * build that produces the release artifacts. That is the only shape this
 * pipeline supports today.
 */
function resolveWindowsSigning(env = process.env) {
  const mode = configuredMode(env);
  if (mode === "none") return { mode, native: false };

  const publisher = present(env, "AMBLE_WINDOWS_PUBLISHER");
  const subject = present(env, "AMBLE_WINDOWS_SIGNER_SUBJECT");
  if (!publisher || !subject) {
    throw new Error(
      "Windows signing requires AMBLE_WINDOWS_PUBLISHER (the certificate subject common name) and AMBLE_WINDOWS_SIGNER_SUBJECT (the exact certificate subject).",
    );
  }
  if (!subject.startsWith("CN=")) {
    throw new Error(
      "AMBLE_WINDOWS_SIGNER_SUBJECT must be the exact certificate subject, starting with CN=.",
    );
  }

  if (mode === "signpath") {
    throw new Error(
      "SignPath signs a finished artifact, but the Windows installer embeds an already-packaged executable. Signing only the installer leaves the app unsigned, so this pipeline does not wire SignPath in. Use a signing mode electron-builder can apply during packaging.",
    );
  }

  if (mode === "azure") {
    const oidc = azureUsesOidc(env);
    requireAll(
      env,
      oidc ? AZURE_KEYS.filter((name) => name !== "AMBLE_AZURE_CLIENT_SECRET") : AZURE_KEYS,
      mode,
    );
    return {
      mode,
      oidc,
      native: true,
      publisher,
      subject,
      azure: {
        endpoint: present(env, "AMBLE_AZURE_SIGNING_ENDPOINT"),
        account: present(env, "AMBLE_AZURE_SIGNING_ACCOUNT"),
        profile: present(env, "AMBLE_AZURE_SIGNING_PROFILE"),
      },
    };
  }

  if (mode === "store") {
    const sha1 = present(env, "AMBLE_WINDOWS_CERT_SHA1");
    const subjectName = present(env, "AMBLE_WINDOWS_CERT_SUBJECT_NAME");
    if ((sha1 === undefined) === (subjectName === undefined)) {
      throw new Error(
        "Windows certificate-store signing needs exactly one of AMBLE_WINDOWS_CERT_SHA1 or AMBLE_WINDOWS_CERT_SUBJECT_NAME.",
      );
    }
    return { mode, native: true, publisher, subject, store: { sha1, subjectName } };
  }

  // pfx
  requireAll(env, ["WIN_CSC_LINK", "WIN_CSC_KEY_PASSWORD"], mode);
  return { mode, native: true, publisher, subject };
}

/**
 * The `win` block electron-builder merges over `electron-builder.yml`.
 *
 * Returning an empty object is what keeps an unsigned build byte-for-byte the
 * build it is today.
 */
function electronBuilderSigning(env = process.env) {
  const plan = resolveWindowsSigning(env);
  if (!plan.native) return {};

  const win = {};
  if (plan.mode === "azure") {
    win.azureSignOptions = {
      endpoint: plan.azure.endpoint,
      codeSigningAccountName: plan.azure.account,
      certificateProfileName: plan.azure.profile,
      publisherName: plan.publisher,
      fileDigest: "SHA256",
      timestampDigest: "SHA256",
      timestampRfc3161: "http://timestamp.acs.microsoft.com",
    };
  } else if (plan.mode === "store") {
    win.signtoolOptions = plan.store.sha1
      ? { certificateSha1: plan.store.sha1, publisherName: plan.publisher }
      : { certificateSubjectName: plan.store.subjectName, publisherName: plan.publisher };
  } else {
    // A PFX is read by electron-builder from WIN_CSC_LINK and
    // WIN_CSC_KEY_PASSWORD; the published identity is the only extra value.
    win.signtoolOptions = { publisherName: plan.publisher };
  }
  return win;
}

module.exports = {
  resolveWindowsSigning,
  electronBuilderSigning,
};
