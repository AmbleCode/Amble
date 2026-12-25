# TypeScript to Rust test map

Run with `cargo test -p amble-relay`. TypeScript sources are in `app/packages/relay/src/`.
Parameterized TypeScript cases have one Rust test each.

## `crypto.test.ts` → `tests/crypto.rs`

| TypeScript                                                   | Rust                                                    |
| ------------------------------------------------------------ | ------------------------------------------------------- |
| generates a valid keypair                                    | `generates_a_valid_keypair`                             |
| roundtrips public key through base64                         | `roundtrips_public_key_through_base64`                  |
| rejects malformed base64                                     | `rejects_malformed_base64`                              |
| rejects noncanonical base64                                  | `rejects_noncanonical_base64`                           |
| rejects a short decoded key                                  | `rejects_a_short_decoded_key`                           |
| rejects a oversized decoded key                              | `rejects_an_oversized_decoded_key`                      |
| derives the same key on both sides                           | `derives_the_same_key_on_both_sides`                    |
| rejects the unsupported key 1..7 peer public key             | `rejects_the_unsupported_key_1_peer_public_key` … `_7_` |
| rejects a short peer public key                              | `rejects_a_short_peer_public_key`                       |
| rejects a oversized peer public key                          | `rejects_an_oversized_peer_public_key`                  |
| roundtrips a string message                                  | `roundtrips_a_string_message`                           |
| roundtrips binary data                                       | `roundtrips_binary_data`                                |
| fails to decrypt with wrong key                              | `fails_to_decrypt_with_wrong_key`                       |
| produces different ciphertext for same plaintext (random IV) | `produces_different_ciphertext_for_same_plaintext`      |
| simulates complete daemon<->client key exchange              | `simulates_complete_daemon_client_key_exchange`         |

## `e2ee-diagnostics.test.ts` → `tests/e2ee_diagnostics.rs`

| TypeScript                                                                                   | Rust                                                                 |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| distinguishes authenticated bad headers from failed authentication without changing messages | `distinguishes_authenticated_bad_headers_from_failed_authentication` |
| preserves handshake wire closure for close                                                   | `preserves_handshake_wire_closure_for_close`                         |
| preserves handshake wire closure for malformed                                               | `preserves_handshake_wire_closure_for_malformed`                     |
| preserves handshake wire closure for version                                                 | `preserves_handshake_wire_closure_for_version`                       |
| separates local protocol failure from wrong_direction after hello                            | `separates_local_protocol_failure_from_wrong_direction_after_hello`  |
| separates local protocol failure from transport_close after hello                            | `separates_local_protocol_failure_from_transport_close_after_hello`  |

## `amble-v2-record.test.ts` → `tests/amble_v2_record.rs`

| TypeScript                                             | Rust                                                     |
| ------------------------------------------------------ | -------------------------------------------------------- |
| rejects authenticated malformed version headers        | `rejects_authenticated_malformed_version_headers`        |
| rejects authenticated malformed kind headers           | `rejects_authenticated_malformed_kind_headers`           |
| rejects authenticated malformed direction headers      | `rejects_authenticated_malformed_direction_headers`      |
| rejects authenticated malformed reserved headers       | `rejects_authenticated_malformed_reserved_headers`       |
| rejects authenticated malformed sequence headers       | `rejects_authenticated_malformed_sequence_headers`       |
| rejects authenticated malformed short headers          | `rejects_authenticated_malformed_short_headers`          |
| rejects ciphertext tampering and unsafe send sequences | `rejects_ciphertext_tampering_and_unsafe_send_sequences` |

## `amble-v2-channel.replay.test.ts` → `tests/amble_v2_channel_replay.rs`

| TypeScript                                                                               | Rust                                                                             |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| duplicate encrypted application write on one channel is never dispatched twice           | `duplicate_encrypted_application_write_on_one_channel_is_never_dispatched_twice` |
| captured hello and encrypted writes cannot authorize mutations on a fresh daemon channel | `captured_hello_and_writes_cannot_authorize_mutations_on_a_fresh_daemon_channel` |

## `encrypted-channel.test.ts` → `tests/encrypted_channel.rs`

| TypeScript                                                                     | Rust                                                                             |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| rejects the daemon handshake when the ready frame fails to send                | `rejects_the_daemon_handshake_when_the_ready_frame_fails_to_send`                |
| waits for transport send completion                                            | `waits_for_transport_send_completion`                                            |
| establishes encrypted channel between daemon and client                        | `establishes_encrypted_channel_between_daemon_and_client`                        |
| exchanges encrypted messages bidirectionally                                   | `exchanges_encrypted_messages_bidirectionally`                                   |
| encrypted messages are opaque to transport                                     | `encrypted_messages_are_opaque_to_transport`                                     |
| does not throw uncaught when handshake hello retry send fails                  | `does_not_throw_uncaught_when_handshake_hello_retry_send_fails`                  |
| reports rejected handshake hello sends                                         | `reports_rejected_handshake_hello_sends`                                         |
| reports rejected sends while flushing the handshake backlog                    | `reports_rejected_sends_while_flushing_the_handshake_backlog`                    |
| fails handshake on invalid hello                                               | `fails_handshake_on_invalid_hello`                                               |
| accepts duplicate hello from the same client without re-keying                 | `accepts_duplicate_hello_from_the_same_client_without_re_keying`                 |
| closes an open daemon channel when a different client key sends hello          | `closes_an_open_daemon_channel_when_a_different_client_key_sends_hello`          |
| preserves ASCII-only binary frames in negotiated mode                          | `preserves_ascii_only_binary_frames_in_negotiated_mode`                          |
| keeps negotiated text as base64 text frames                                    | `keeps_negotiated_text_as_base64_text_frames`                                    |
| new client stays base64-only when an old daemon does not accept the capability | `new_client_stays_base64_only_when_an_old_daemon_does_not_accept_the_capability` |
| new daemon stays base64-only for an old client and drains pipelined traffic    | `new_daemon_stays_base64_only_for_an_old_client_and_drains_pipelined_traffic`    |

## `secure-channel.test.ts` → `tests/secure_channel.rs`

| TypeScript                                                                                  | Rust                                                                                          |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| negotiates protected mode between two updated peers and carries both frame kinds            | `negotiates_protected_mode_between_two_updated_peers_and_carries_both_frame_kinds`            |
| sends both text and binary records as binary frames without base64 overhead when negotiated | `sends_both_text_and_binary_records_as_binary_frames_without_base64_overhead_when_negotiated` |
| interoperates with older peers sending base64 text frames in both directions                | `interoperates_with_older_peers_sending_base64_text_frames_in_both_directions`                |
| falls back to base64 text frames when a peer negotiates binaryCiphertext=false              | `falls_back_to_base64_text_frames_when_a_peer_negotiates_binary_ciphertext_false`             |
| carries frames larger than one Noise message                                                | `carries_frames_larger_than_one_noise_message`                                                |
| flushes sends queued before the handshake completes, in order                               | `flushes_sends_queued_before_the_handshake_completes_in_order`                                |
| rejects an exact duplicate record and delivers nothing twice                                | `rejects_an_exact_duplicate_record_and_delivers_nothing_twice`                                |
| rejects a reflected record                                                                  | `rejects_a_reflected_record`                                                                  |
| closes the browser socket and reports the close when a record fails at the client           | `closes_the_browser_socket_and_reports_the_close_when_a_record_fails_at_the_client`           |
| rejects out-of-order records and delivers nothing from them                                 | `rejects_out_of_order_records_and_delivers_nothing_from_them`                                 |
| rejects a tampered record without delivering it                                             | `rejects_a_tampered_record_without_delivering_it`                                             |
| closes on plaintext application traffic                                                     | `closes_on_plaintext_application_traffic`                                                     |
| answers an identical hello retry with the identical ready and keeps counters                | `answers_an_identical_hello_retry_with_the_identical_ready_and_keeps_counters`                |
| closes when a different hello arrives on an open channel                                    | `closes_when_a_different_hello_arrives_on_an_open_channel`                                    |
| answers an identical hello that arrives while the ready send is in flight                   | `answers_an_identical_hello_that_arrives_while_the_ready_send_is_in_flight`                   |
| closes when a different hello arrives while the ready send is in flight                     | `closes_when_a_different_hello_arrives_while_the_ready_send_is_in_flight`                     |
| does not let a recorded hello and records replay into a fresh daemon channel                | `does_not_let_a_recorded_hello_and_records_replay_into_a_fresh_daemon_channel`                |
| rejects a present but invalid protected hello instead of falling back                       | `rejects_a_present_but_invalid_protected_hello_instead_of_falling_back`                       |
| rejects a malformed protected ready instead of waiting for a legacy one                     | `rejects_a_malformed_protected_ready_instead_of_waiting_for_a_legacy_one`                     |
| rejects a tampered protected ready and never retries legacy                                 | `rejects_a_tampered_protected_ready_and_never_retries_legacy`                                 |
| rejects a ready that selects an unoffered parameter                                         | `rejects_a_ready_that_selects_an_unoffered_parameter`                                         |
| stripping protected from the ready does not downgrade a protected daemon                    | `stripping_protected_from_the_ready_does_not_downgrade_a_protected_daemon`                    |
| client with a protected minimum refuses a legacy-only daemon                                | `client_with_a_protected_minimum_refuses_a_legacy_only_daemon`                                |
| daemon with a protected minimum refuses a legacy-only client                                | `daemon_with_a_protected_minimum_refuses_a_legacy_only_client`                                |
| new client against an old daemon negotiates legacy and exchanges records                    | `new_client_against_an_old_daemon_negotiates_legacy_and_exchanges_records`                    |
| old client against a new daemon negotiates legacy and keeps legacy retry semantics          | `old_client_against_a_new_daemon_negotiates_legacy_and_keeps_legacy_retry_semantics`          |

## `amble-v2-compat.test.ts` → `tests/amble_v2_compat.rs`

The TypeScript cases that read the real clock are pinned before the retirement date, so they
keep passing after it.

| TypeScript                                                                     | Rust                                                                             |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| updated daemon admits a previous-release client and exchanges both frame kinds | `updated_daemon_admits_a_previous_release_client_and_exchanges_both_frame_kinds` |
| updated client reaches a previous-release daemon when told the peer protocol   | `updated_client_reaches_a_previous_release_daemon_when_told_the_peer_protocol`   |
| a protected minimum refuses a previous-release client                          | `a_protected_minimum_refuses_a_previous_release_client`                          |
| a protected client minimum refuses to speak amble-v2                           | `a_protected_client_minimum_refuses_to_speak_amble_v2`                           |
| uses 2026-12-25 as the owner's date and keeps v2 until it starts               | `uses_2026_12_25_as_the_owners_date_and_keeps_v2_until_it_starts`                |
| refuses a v2-only peer with the close its own client understands               | `refuses_a_v2_only_peer_with_the_close_its_own_client_understands`               |
| a new client does not speak the retired protocol                               | `a_new_client_does_not_speak_the_retired_protocol`                               |

## `handshake-lifetime.test.ts` → `tests/handshake_lifetime.rs`

| TypeScript                                                                        | Rust                                                                                |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| stops handshake retries after client close without a socket acknowledgment        | `stops_handshake_retries_after_client_close_without_a_socket_acknowledgment`        |
| stops handshake retries after handshake rejection without a socket acknowledgment | `stops_handshake_retries_after_handshake_rejection_without_a_socket_acknowledgment` |

## Other TypeScript files

| File                                                                                      | Status                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dist-handshake-parity.test.ts`: keeps Node dist handshake message types in sync with src | `keeps_handshake_message_types_on_the_current_protocol` in `tests/encrypted_channel.rs`. There is no built JavaScript to grep, so the frames actually sent are checked. |
| `package-exports.test.ts`                                                                 | Not applicable: checks the npm package's export map.                                                                                                                    |
| `calls-client`, `client-identity`, `nearby-pairing`, `protected-records` tests            | Ported in `amble-relay-noise` and `amble-relay-pairing`.                                                                                                                |

## Rust-only tests

- `src/vector_tests.rs`: byte-for-byte checks against `fixtures/vectors.json`, produced by
  running the TypeScript code (`fixtures/generate.mts`): box, records, base64 acceptance,
  invalid-hello error texts, and whole legacy and v2 session transcripts.
- `tests/timers.rs`: hello retry cadence, 10 s handshake deadlines, legacy-daemon rejection.
- `tests/interop.rs` with `interop/driver.mjs`: the built TypeScript against the Rust channels
  over 127.0.0.1, in both directions: protected (binary and base64 records), legacy (with and
  without binary ciphertext), amble-v2, chunked messages, refusals and close codes. Needs Node
  and `npm run build` in `app/packages/relay`; otherwise it prints why it was skipped. It does not
  rebuild `dist`, so rebuild after changing the TypeScript.
