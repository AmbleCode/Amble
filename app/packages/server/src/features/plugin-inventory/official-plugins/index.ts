import path from "node:path";
import { lt, valid } from "semver";
import type { PluginUpdatePreview, PluginUpdateProposal } from "@getpaseo/protocol/messages";
import { releaseInstallVersion } from "../../../server/plugins/builtin/addons.js";

/**
 * Amble Design and Video Editor used to be release ZIPs that the add-on installer unpacked into
 * `<home>/addons`. They are now ordinary plugins listed from their own repositories. This is the
 * move from one to the other: it is offered as a plugin update and happens only when a person asks
 * for it. The plugin keeps its ID, so its enabled state, settings and data stay.
 */

export interface AmblePluginListing {
  listingId: string;
  version: string;
  artifact: { kind: "git"; remote: string; commit: string; pluginPath?: string };
}

export type AmblePluginLookup = (pluginId: string) => AmblePluginListing | null;

export interface AddonMove {
  pluginId: string;
  listing: AmblePluginListing;
  installedVersion: string;
  /** The add-on installer's own folder, which nothing else uses once the plugin has moved. */
  sourcePath: string;
}

/**
 * The move waiting for an installed plugin, or null. Only the add-on installer's own release folder
 * qualifies: a Git or npm install, or a folder someone unpacked or develops in, is left alone. A
 * listing older than the installed copy is never offered.
 */
export function findAddonMove(input: {
  pluginId: string;
  sourcePath: string;
  home: string;
  lookup: AmblePluginLookup;
}): AddonMove | null {
  const installedVersion = releaseInstallVersion(input.sourcePath, input.home, input.pluginId);
  if (!installedVersion) return null;
  const listing = input.lookup(input.pluginId);
  if (!listing || !valid(listing.version) || lt(listing.version, installedVersion)) return null;
  return {
    pluginId: input.pluginId,
    listing,
    installedVersion,
    sourcePath: path.resolve(input.sourcePath),
  };
}

/** The move as an update every client can already show and apply. Reads nothing remote. */
export function addonMovePreview(
  move: AddonMove,
): PluginUpdatePreview & { proposal: PluginUpdateProposal } {
  const identity = { kind: "directory" as const, path: move.sourcePath };
  const { remote, commit } = move.listing.artifact;
  const target = { kind: "git" as const, commit };
  return {
    id: move.pluginId,
    outcome: "update",
    current: { identity, currentRevision: move.installedVersion },
    target,
    links: [`${remote.replace(/\.git$/u, "")}/tree/${commit}`],
    proposal: {
      id: move.pluginId,
      expected: { identity, installationRoot: move.sourcePath, revision: move.installedVersion },
      target,
    },
  };
}

/** A proposal is applied only while it still describes exactly the move that is waiting. */
export function assertAddonMoveCurrent(move: AddonMove, proposal: PluginUpdateProposal): void {
  const expected = addonMovePreview(move).proposal;
  if (
    proposal.expected.identity.kind !== "directory" ||
    proposal.expected.identity.path !== move.sourcePath ||
    proposal.expected.installationRoot !== expected.expected.installationRoot ||
    proposal.expected.revision !== expected.expected.revision ||
    proposal.target.kind !== "git" ||
    proposal.target.commit !== move.listing.artifact.commit
  )
    throw new Error(`Plugin ${move.pluginId} changed since review; check again`);
}
