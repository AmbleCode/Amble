# Specialist sharing

Bots reach every connected Owner computer and client through `../host-sync`, the way
workspaces do. There is no sharing switch: Viewers never receive Bots. The older
signed-in **Account sharing** control and its client publisher were removed; the host
account RPC stays for older peers only and nothing in the app calls it.

Public entry: `index.ts`. `settings.tsx`/`library.tsx` retain the dormant
computer-sharing components for older data; the Chords screen no longer composes
them. Add to this device re-reads the exact record after confirmation and creates
a private snapshot with empty capability policy. Existing notes, task drafts and
canonical chats are retained.

No credentials, model/profile bindings, tool grants, Spaces or conversations are
copied. Shared text is reference data, not a host grant. Local changes require an
explicit update of the published definition. Recipients' private copies survive
withdrawal, as disclosed before confirmation. Existing chat sharing is unchanged.

Visibility and connection identity fence reads and outgoing UI results. Hidden
retained settings/navigation pause requests and actions. Refresh belongs to the
visible surface; there is no background monitoring loop. Unknown writes disable
mutations until a read checks the host record. Old/offline/denied peers are
unavailable rather than empty. The host remains the permission owner.
