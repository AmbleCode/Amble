/**
 * Add-ons that are not offered in the phone layout. Matched by id because a plugin manifest cannot
 * declare client platforms, and the published Amble Design package registers on phones too.
 */
const NOT_OFFERED_ON_PHONES: ReadonlySet<string> = new Set(["amble-design", "video-editor"]);

/**
 * The plugins whose entries (sidebar rows, panels, commands) the current layout offers. `compact`
 * is `useIsCompactFormFactor()`. The add-ons stay installed, enabled and manageable.
 */
export function pluginsOfferedInLayout<Plugin extends { id: string }>(
  plugins: Plugin[],
  compact: boolean,
): Plugin[] {
  return compact ? plugins.filter((plugin) => !NOT_OFFERED_ON_PHONES.has(plugin.id)) : plugins;
}
