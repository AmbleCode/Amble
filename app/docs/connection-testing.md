# Connecting a device: what is tested

Pairing is how most people first use Amble, so every way in is listed here with what a test
proves and what still has to be tried by hand. Add a row when you add a way to connect.

"Real host" means a running daemon and a client, with a stand-in relay where one is needed.

| Way in                                     | Automated                                                                                                                                                             | Not covered; check by hand                                                                    |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Pairing link over the relay                | Real host: the daemon makes the link, the app's parser reads it, the device pairs, connects and reconnects after a restart. Used code and unknown credential refused. | Opening the link from another app on a phone.                                                 |
| QR code                                    | Same link as above (the code holds exactly the link).                                                                                                                 | Camera scan on iOS and Android, with and without the app installed.                           |
| Nearby                                     | Real HTTP exchange with the app's client, code, enrollment, rate limits; discovery packet format.                                                                     | Multicast discovery on a real network, the iOS local network prompt, the computer's firewall. |
| Six-digit code over the local network      | Real listener and encrypted channel: admit, revoke, refused origins and hosts.                                                                                        | A second physical device.                                                                     |
| Direct address, with or without password   | Real host: connects, wrong password refused, nothing listening fails.                                                                                                 | Tailscale or another VPN address.                                                             |
| Sign in to see your computers              | Host side with a stand-in account service: enroll, other account denied.                                                                                              | The live account directory and a real sign-in.                                                |
| SSH                                        | Tunnel and transport unit tests (`packages/client`, `packages/protocol`).                                                                                             | No test against a real SSH server: connect from the desktop app.                              |
| Another computer's host, added to this one | `connected-hosts/hosts.e2e.test.ts` in the full suite.                                                                                                                | Two real computers.                                                                           |
| Reconnect after the computer restarts      | Real host, over the relay.                                                                                                                                            | After a phone reboot, and after the computer changes network.                                 |

Version skew: `packages/protocol/src/pairing-releases.test.ts` holds today's codes against the
rules of every released app, and today's app against what every released computer sends. CI
records a new release tag by itself. Run
`node packages/protocol/scripts/record-pairing-releases.mjs` and commit the file when you can.

Errors: `packages/app/src/utils/pairing-error.test.ts` requires a sentence for every refusal a
device can receive, and that "couldn't reach" is said only when nothing answered.

Live services: `.github/workflows/connection-live-check.yml` runs every six hours. It proves an
entitled computer is accepted only when the `RELAY_CANARY_SERVER_ID` repository variable is set.

## Before a release, on real devices

1. Phone on the store build, computer on the release build: pair by QR code.
2. The same with the pairing link, sent to the phone and tapped.
3. Nearby on a fresh Windows install, with the network set to Public and again to Private.
4. Nearby on iOS after denying, then allowing, local network access.
5. Phone on mobile data: the paired computer connects over the relay.
6. Restart the computer; the phone reconnects without pairing again.
