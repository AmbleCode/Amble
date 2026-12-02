# Connection recovery

Keeps saved computers retrying without anyone pressing **Repair**
(docs/implementation/mobile-stay-connected-20261129.md).

- After a network change, or after more than 30 seconds in the background, it forgets nearby
  results from the previous network and asks the runtime to try every saved route now. A
  healthy connection is only checked.
- For a computer added through the account that has been unreachable for 60 seconds, a phone
  reads the signed-in account directory and saves the relay address listed there when the
  pinned identity matches. At most once in 10 minutes per computer, doubling up to an hour.

It does not enroll, issue or replace a credential, or clear a rejection, so it cannot
restore revoked access. Both steps skip a computer while its refusal shows as the connection
error. The runtime shows no error while probing or reconnecting, or when only a probe saw
the refusal, so such a computer is then retried like any outage and refuses again.

## Public entry

`index.ts` exports `startConnectionRecovery(store)`, called once from the app root.
`network-source.native.ts` uses `@react-native-community/netinfo`; browsers use the
`online` and `offline` events.
