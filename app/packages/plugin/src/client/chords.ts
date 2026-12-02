/** Optional Chords client bridge. Supplied by the viewing Amble app.
 * Metadata describes only the current selection. This module grants no host,
 * filesystem, conversation-send or page-library authority. */
import type { ComponentType } from "react";
import type { PluginCleanup } from "../contracts.js";

/** Host Lucide names only; Chords keeps its existing icon language. */
export type ChordsIcon =
  | "Sparkles"
  | "List"
  | "FileText"
  | "Check"
  | "Info"
  | "Settings"
  | "Download";

export interface ChordsSelection {
  readonly bot?: Readonly<{ id: string; name: string }>;
  readonly space?: Readonly<{ id: string; name: string }>;
  readonly page?: Readonly<{ id: string; title: string }>;
}

export interface ChordsHost {
  readonly selection: ChordsSelection;
  /** Hidden contributions are unmounted; components own effect cleanup. */
  readonly visible: true;
}

export declare function useChordsHost(): ChordsHost;

interface ChordsContributionBase {
  /** Unique within this plugin and contribution kind. */
  readonly id: string;
  /** Lower values appear first; ties sort by plugin id and contribution id. */
  readonly order?: number;
}

export interface ChordsQuickAction extends ChordsContributionBase {
  readonly kind: "quick-action";
  readonly label: string;
  readonly icon: ChordsIcon;
  /** Literal draft text, never evaluated or sent. */
  readonly promptDraft: string;
}

export interface ChordsSettingsSection extends ChordsContributionBase {
  readonly kind: "settings-section";
  readonly label: string;
  /** Use @getpaseo/plugin/client/ui settings primitives. */
  readonly Component: ComponentType;
}

export interface ChordsPanel extends ChordsContributionBase {
  readonly kind: "panel";
  readonly label: string;
  readonly icon: ChordsIcon;
  readonly location: "page" | "space";
  readonly Component: ComponentType;
}

export interface ChordsBadge extends ChordsContributionBase {
  readonly kind: "badge";
  readonly text: string;
  readonly icon: ChordsIcon;
  readonly location: "bot-row" | "overview";
  /** Optional filter; no bot directory is passed to the plugin. */
  readonly botId?: string;
}

export interface ChordsExportFormat extends ChordsContributionBase {
  readonly kind: "export-format";
  readonly label: string;
  readonly icon: ChordsIcon;
  /** Suffix only, for example txt; the host owns the safe filename. */
  readonly extension: string;
  readonly mimeType: string;
  /** Called only on explicit export, with the selected page's snapshot. No save API. */
  readonly convert: (markdown: string, signal: AbortSignal) => string | Promise<string>;
}

export interface ChordsEditorBlock extends ChordsContributionBase {
  readonly kind: "editor-block";
  readonly label: string;
  readonly icon: ChordsIcon;
  /** Slash menu name, scoped by plugin id; never a conversation command. */
  readonly command: string;
  readonly description: string;
  /** Insert through the editor owner's normal Markdown transaction and undo. */
  readonly markdown: string;
}

/** Existing Amble color and radius tokens only; no CSS, fonts or icons. */
export interface ChordsThemeTokens {
  readonly background?: string;
  readonly surface1?: string;
  readonly foreground?: string;
  readonly foregroundMuted?: string;
  readonly border?: string;
  readonly interactionHighlight?: string;
  readonly "borderRadius.md"?: number;
  readonly "borderRadius.lg"?: number;
}

export interface ChordsTheme extends ChordsContributionBase {
  readonly kind: "theme";
  readonly tokens: ChordsThemeTokens;
}

export type ChordsContribution =
  | ChordsQuickAction
  | ChordsSettingsSection
  | ChordsPanel
  | ChordsBadge
  | ChordsExportFormat
  | ChordsEditorBlock
  | ChordsTheme;

/** Bound to this installation. Removal is idempotent; unload removes all registrations.
 * Declare requirements.capabilities: ["chords-v1"] in the plugin manifest. */
export declare function registerChordsContribution(contribution: ChordsContribution): PluginCleanup;
