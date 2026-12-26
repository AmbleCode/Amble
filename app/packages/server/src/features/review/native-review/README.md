# Native review

No app screen opens this since Review result was removed in 0.2.9. It uses the existing native-review admission, manager foreground stream,
conversation history and Stop owners. Codex dispatches `review/start`; Claude uses
the supported `/code-review` command on its already-live idle query. Inspect does
not create a provider runtime. Claude support requires native version 2.1.218 or
later, the reported `ReportFindings` tool and command discovery; missing evidence
is unavailable. The pinned CLI's structured-report switch is set on the existing
shared launch/usage environment.

Codex supports uncommitted, branch and commit targets. Claude supports explicit
branch comparisons and commit ranges. Its no-target command also includes branch
commits, so it cannot claim an uncommitted-only review through this interface.
Review starts no automatic fix or forge posting.

The existing checkout diff owner supplies a qualified source snapshot before
dispatch. Commit review retains its immutable SHA. This records the source at
start; it does not freeze files while a native provider reads them. The app watches
the same comparison and rechecks it at explicit open/draft actions. Changed or
unqualified snapshots are stale or unavailable. Native prose remains readable in
the canonical conversation; only recognized Codex file/line reports and exact
Claude `ReportFindings` payloads become structured rows. Unrecognized prose never
means that there were no findings. Claude severity remains unknown when omitted.

`NativeReviewFindings` bounds and scopes rows. `retainNativeReview` uses existing
runtime-info persistence and requires exact provider, native session and native
configuration-home identities. Different or unknown identities do not inherit the
report. Interrupted historical running state becomes unavailable. Developer
egress strips the whole-repository report because it cannot project a permitted
file subset; app-only authorization remains with the existing session owner.

The implementation record and all check attempts live in
`docs/implementation/kilo-features-20261023.md` and
`output/kilo-features-20261023/native`. Provider fixtures establish source behavior,
not live inference, installed-device or release compatibility acceptance.
