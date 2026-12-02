# Share chooser

One **Share** entry in a chat's Fork menu replaces the two entries "Share chat" and "Share this chat".
It opens a small chooser (a flyout beside the menu on a wide window; a page of the menu's bottom
sheet on a phone) with two equal choices and nothing pre-selected:

- **Share a snapshot**: the read-only chat code (`features/conversations/chat-share`).
- **Invite to this chat**: the live invitation link (`features/conversations/workspace-share`).

Opening the chooser creates nothing. Each choice calls, unchanged, the action its old menu entry
called (`useChatShareAction`, `useInviteToChatAction`), so permission checks, confirmations, scopes,
Owner-only gates and error handling stay where they were. A choice that is not offered for this chat
is shown disabled with the reason; the Share entry itself is absent only when neither choice is
offered, as before. The rows are the menu engine's own, so arrow keys, Tab, Escape and focus return
come from `components/ui/menu`.

Call site: `components/assistant-fork-menu.tsx` calls `useShareMenu`, passes its
`pages` and `entry`, and opts into `compactMode="sheet"`.
