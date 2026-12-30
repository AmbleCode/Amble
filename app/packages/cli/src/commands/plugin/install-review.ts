import type { PluginInstallPreview } from "@getpaseo/protocol/messages";

interface InstallReviewClient {
  previewPluginInstall(input: { source: string; ref?: string }): Promise<PluginInstallPreview>;
}

export interface InstallReviewInput {
  source: string;
  ref?: string;
  yes?: boolean;
}

export interface InstallReviewInteraction {
  interactive: boolean;
  structured: boolean;
  write(text: string): void;
  confirm(message: string): Promise<boolean>;
}

export type InstallReview =
  | { outcome: "install"; source: string; ref?: string }
  | { outcome: "declined" };

export function formatInstallPreview(preview: PluginInstallPreview): string {
  const lines = [`${preview.name ?? preview.id} (${preview.id}) from ${preview.kind}`];
  if (preview.description) lines.push(`  ${preview.description}`);
  if (preview.pin) lines.push(`  ${preview.kind === "git" ? "Commit" : "Version"}: ${preview.pin}`);
  if (preview.build.length > 0) {
    lines.push("  Runs on this host when installed:");
    for (const command of preview.build) lines.push(`    ${command.join(" ")}`);
  }
  if (preview.alreadyConfigured)
    lines.push(
      `  A plugin with ID "${preview.id}" is already configured; pass --id to choose another.`,
    );
  return `${lines.join("\n")}\n`;
}

/** Replaces the version of an `npm:name@spec` source, keeping a leading scope. */
export function pinNpmSource(source: string, version: string): string {
  const spec = source.slice("npm:".length);
  const at = spec.lastIndexOf("@");
  const name = at > 0 ? spec.slice(0, at) : spec;
  return `npm:${name}@${version}`;
}

/**
 * Shows what an install would bring before the person trusts it, then installs exactly that
 * Git commit or npm version. It asks only in an interactive terminal; `--yes`, piped input and
 * structured output keep installing without a question, as before.
 */
export async function reviewPluginInstall(
  client: InstallReviewClient,
  input: InstallReviewInput,
  interaction: InstallReviewInteraction,
): Promise<InstallReview> {
  const asIs: InstallReview = {
    outcome: "install",
    source: input.source,
    ...(input.ref ? { ref: input.ref } : {}),
  };
  if (input.yes || interaction.structured || !interaction.interactive) return asIs;
  const preview = await client.previewPluginInstall({ source: input.source, ref: input.ref });
  interaction.write(formatInstallPreview(preview));
  if (!(await interaction.confirm("Trust and install this plugin? [y/N] "))) {
    return { outcome: "declined" };
  }
  if (!preview.pin) return asIs;
  if (preview.kind === "git") return { outcome: "install", source: input.source, ref: preview.pin };
  if (preview.kind === "npm" && input.source.startsWith("npm:"))
    return { outcome: "install", source: pinNpmSource(input.source, preview.pin) };
  return asIs;
}
