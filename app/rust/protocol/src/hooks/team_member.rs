//! Hand-written hooks of `src/team-member.ts`. Ids are listed in `hooks-manifest.json`.

use crate::logic::code::js::truthy;
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("team_member.refine.00c034d8ab", |link| {
        link.get("relay").is_some() || link.get("lan").is_some()
    }),
    Hook::refine("team_member.refine.6085fbbe75", |link| {
        let (lan, relay) = (&link["lan"], &link["relay"]);
        !truthy(link.get("lan"))
            || !truthy(link.get("relay"))
            || (lan["serverId"] == relay["serverId"]
                && lan["daemonPublicKeyB64"] == relay["daemonPublicKeyB64"])
    }),
];
