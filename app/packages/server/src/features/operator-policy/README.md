# Operator feature policy

An operator who runs Amble for other people can turn off named controls. The host reads one policy,
tells the app which controls are off, and refuses the matching requests. Hiding a control is not the
only barrier.

## Policy

`AMBLE_FEATURES` holds the policy JSON. `AMBLE_FEATURES_FILE` names a file holding it and wins when
both are set. Neither set means every control stays on.

```json
{ "version": 1, "disabled": ["devices.pair"] }
```

Anything the host cannot read as exactly this shape (bad JSON, an unreadable file, another version,
an unknown key, an unknown id) turns off **every** catalogued control. A policy nobody can read is
treated as the strictest one. The policy is read once when the daemon starts.

## Catalogue

`catalogue.ts` lists each id, what it hides and what stays available, and the request types the host
refuses. A control joins the policy only by an explicit entry there.

| Id             | Hides                                               | Refuses                            |
| -------------- | --------------------------------------------------- | ---------------------------------- |
| `devices.pair` | Pair a device. Devices already paired keep working. | `daemon.get_pairing_offer.request` |

## Wiring

- `session.ts` answers a refused request with `rpc_error` code `FEATURE_DISABLED`.
- `server_info.disabledFeatures` lists the ids that are off. An older host omits it.
- The app reads it through `runtime/operator-features.ts` and does not render the control.

## Not here

Per-person policy, remote policy, signing, and changes to plan entitlements. Entitlements and this
policy are separate and both apply.

## Upstream

The shape (a catalogue of stable ids, `version: 1`, fail closed on malformed input) is re-expressed
from OpenHands Agent Canvas `src/feature-policy/feature-policy.ts` and `config/features.json`
(MIT, `OpenHands/OpenHands` at `c83a461affe84c22852783265fc6dfb25c32b9da`). No upstream code is
copied.
