/**
 * Every Amble Routing disclosure string in one place, so a legal edit touches one file.
 * Sources: the owner's October 27 notice requirement and the two October 27 legal reviews
 * (docs/plan/amble-routing-legal-20261027.md and docs/plan/amble-routing-legal-independent-20261027.md);
 * the more conservative independent wording is adopted. Every locale uses this English text
 * until counsel signs off, because a translation of legal copy needs the same review.
 * The Routing page shows `notice` at all times: it is not collapsible, dismissible or behind a
 * tooltip, and no string here says or implies that a provider permits or approves this.
 */
export const ambleRoutingDisclosure = {
  /** Always shown above the list. */
  notice:
    "Use only accounts you own and pay for. When one returns an error, Amble continues on the next. This is for people with multiple paid accounts, not for jumping between free accounts or free tiers. Some providers limit how many accounts one person may hold, or don't allow extra accounts or projects to get around usage limits. You're responsible for following each provider's terms.",
  /** How the list behaves; shown once under the notice. */
  header:
    "Amble tries these in order. If one fails, the next one continues your chat. Each service's own terms and limits still apply.",
  /** Shown when adding an entry from a service the list does not yet include. */
  newServiceNote:
    "Switching to {{service}} sends this chat's history, including file contents and tool results, to {{service}}.",
  /** Required checkbox when adding an entry whose service already has another entry. */
  separateAccounts: "I own this account and its provider's terms allow me to use it this way.",
  /** Shown when the host marks extra subscription logins manual-only. */
  multipleLogins:
    "More than one {{service}} subscription login is listed. Amble won't switch between them automatically.",
  /** Shown for an unpaid or free-tier source. */
  freeTier: "{{service}} may use free-tier chats to improve its products.",
} as const;
