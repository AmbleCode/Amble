import { prepareTextFieldsMatcher } from "@getpaseo/protocol/search/text-match";

interface NamedHistoryEntry {
  agent: { title?: string | null };
  project?: {
    projectName: string;
    workspaceName?: string | null;
    checkout: { currentBranch?: string | null };
  } | null;
  contentMatch?: unknown;
}

/**
 * Chats are searched by name. A host that also matches message text marks those rows with
 * `contentMatch`; a marked row stays only when a name matches too. With `titlesOnly`, every row is
 * from one workspace, so only titles tell rows apart.
 * COMPAT(nameOnlySearch): added in v0.22.3, remove after 2027-06-27 once hosts match names only.
 */
export function nameOnlyMatches<Entry extends NamedHistoryEntry>(
  entries: Entry[],
  search: string,
  { titlesOnly = false }: { titlesOnly?: boolean } = {},
): Entry[] {
  const matches = prepareTextFieldsMatcher(search, { typoTolerant: true });
  return entries.filter(({ agent, project, contentMatch }) => {
    if (!contentMatch) return true;
    const title = agent.title ?? "";
    return matches(
      titlesOnly
        ? [title]
        : [
            project?.workspaceName ?? "",
            title,
            project?.checkout.currentBranch ?? "",
            project?.projectName ?? "",
          ],
    );
  });
}
