# Browser profiles

Named persistent identities for ordinary development browser tabs on this device.
The existing `persist:paseo-browser` partition remains Default, preserving current
sign-ins. Every new profile has its own UUID-derived partition. Catalog creation,
rename and refresh leave current guests untouched. Default cannot be renamed or
deleted. Missing profile IDs fail rather than falling back to a different identity.

The manager supports create/list/resolve/rename, cookie-only cloning, reviewed
JSON/Playwright/Netscape cookie-file import and deletion. Close every source/target
tab or popup before clone/import/delete; this includes parked resident guests.
Profile switching is confirmed and replaces only the chosen ordinary guest through
the existing browser lifecycle owner. Private preview storage is never in this
catalog. Phone/browser-only builds show the actual desktop availability limit.

A tab of a workspace on another computer uses the chosen profile through that
computer, in a separate partition for each computer. Sign-ins and imported cookies
saved on this computer are used when the tab is set to browse locally. Removing a
profile clears its data for every computer. Private previews and the app-only viewer
are always local.

Cookie values never leave main. A native picker supplies the file; renderer calls
cannot pass paths. Files are bounded to 2 MiB and 5,000 cookies. Reviews last five
minutes and are bound to the requesting window and profile. Select exact domains
before explicitly replacing their cookies. Unselected domains remain intact.
Malformed input aborts before mutation. Unsupported partitioned cookies, expired
cookies, device-bound Google cookies and their exact domains are omitted and
reported. Existing partitioned destination cookies prevent destructive replacement.
Deletion clears storage/cache/auth and refuses to run while a profile has guests.
Clear data does the same clearing for a named profile after confirmation and keeps the
profile; Default is cleared from Settings > Browser data.

Cloning copies supported cookies only. It deliberately omits local storage,
IndexedDB, service workers, cache, permissions and partitioned cookies, with explicit
confirmation and reported omissions. A clone is an independent persistent identity,
not an assertion that every site's sign-in can be transplanted.

`index.ts` is the main public entry. Session and IPC dependencies are injected;
the feature cannot grant itself access. All mutations recheck the caller after
queueing, and import rechecks after native file selection/read. An import transaction
blocks new profile attachments, snapshots exact affected domains, then clears/writes
and flushes. Failure attempts rollback; incomplete rollback returns a recovery code.
No raw exceptions, file paths or cookie contents cross IPC.

See [INTEGRATION.md](INTEGRATION.md) for exact main/preload/host/pane wiring and
integration acceptance; `legal/third-party-notices.txt` for license details.
This is a late candidate excluded from the current Stage2/test build.

| Existing workflow                  | Retained owner / new entry                                                                       | Evidence                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Existing ordinary sign-ins         | Immutable Default partition                                                                      | `manager.test.ts`                                                         |
| Legacy per-tab cleanup/clear       | Existing `browser-profile.ts` unchanged                                                          | Existing `browser-profile.test.ts`; integration rerun required            |
| Private authenticated previews     | Existing private-preview gates and partition owners; excluded from catalog                       | Allowlist denials in `manager.test.ts`; integration regression required   |
| Live/parked tabs and popup windows | Existing resident/registry owners; manager refuses busy deletion/import/clone                    | Manager/IPC tests; Electron acceptance required                           |
| Address/composer/annotation drafts | Existing pane/form owner, narrow replacement callback                                            | App model tests; production remount acceptance required                   |
| Site permissions/automation        | Existing main permission and browser registry owners; named sessions composed with same policies | IPC denial tests; production gate regression required                     |
| Browser data clear                 | Existing Settings control and scope unchanged                                                    | Parent integration responsibility                                         |
| Create/switch/clone/delete/import  | New themed manager through public app feature entry                                              | Focused feature tests and app browser tests; see scoped validation record |

Desktop-only additive IPC needs no shared protocol bump or new ADR in isolation.
The coordinator owns version/ADR decisions for the combined six-feature change.

The lifecycle successor invalidates the earlier 47-file candidate. It adds a main
registration transaction: prepare validates the candidate without replacing the
canonical guest, commit compares the previous mapping, and cancel restores it.
Late commits after cancellation fail. A restoration failure retains both guests
and its token, shows `BROWSER_PROFILE_SWITCH_RECOVERY`, and retries restoration
before another switch. Guest publication and the saved ordinary profile ID occur
in the same JavaScript turn. The pane's modal stays mounted with drafts retained
when hidden; hidden/revealed panes invalidate pending switches.

Disposal blocks queued and subsequent work. An inspector still opening is cancelled;
an inspector leased to a cookie transaction remains alive for compensating rollback.
`dispose()` returns a promise that main awaits before finishing cleanup. Already
issued native storage writes may settle; no following import/catalog step or outgoing
metadata gains admission. Cookie rollback remains allowed solely to restore the
already-authorized snapshot. Snapshot, mutation and outgoing checks are covered by
new cases, all still UNVALIDATED.

Profiles use the same **local device settings authority** as the existing browser
data control. The production gate checks the trusted app origin, exact top frame,
live WebContents and membership in main's owned-window set. Remote apps, private
preview guests, foreign/child frames and unowned popups cannot invoke it. A local
owned app window on `/viewer` retains local device authority; remote host roles
neither grant nor revoke that local settings authority. The original escalation
finding was withdrawn after tracing the guest preload and IPC boundary. No new
renderer role flag, remote credential lookup or remote permission mapping is used.
