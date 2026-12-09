# Amble Cloud usage on Billing

Settings > Account > Billing shows how much of Amble Cloud the signed-in account has used.
`index.ts` is the public entry; `screens/settings/billing-page.tsx` composes it after Hosted
usage.

## Source of the figures

One read-only `meter` request through the existing Cloud client
(`features/cloud/cloud-workspaces`), so Desktop keeps Main's account bearer and Web Access gate.
Nothing here is estimated or derived from computer lists.

| Shown        | Reported value                                      |
| ------------ | --------------------------------------------------- |
| Running time | `runningSeconds`, shown in hours                    |
| Storage      | `retainedStorageGiB`, the disk kept now             |
| Included     | `allowance.runningSecondsPerMonth` and `storageGiB` |
| Period       | `periodStart` to `periodEnd`, a rolling window      |

The window rolls with time. The service reports no reset instant, so none is shown.

The service reports its allowance for any account it admits. The allowance, percentage and bar
are shown only when verified billing state includes Cloud; otherwise the amounts stand alone.
Spending limit and estimated cost stay on Settings > Amble Cloud.

## States

Loading, signed out, unavailable (no account services, no Cloud client, refused or failed read),
Web Access off, sign-in expired, not included in the plan, no usage, and last-known figures after
a failed refresh. A control service without the meter route reads as unavailable.
