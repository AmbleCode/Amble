# TypeScript to Rust test map

Sources are in `app/packages/relay/src/`. Each `test.each` / `it.each` case has its own Rust test.

## client-identity.test.ts → tests/client_identity.rs

| TypeScript                                                               | Rust                                                                       |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| a bounded identity denial is thrown with the host verdict                | `a_bounded_identity_denial_is_thrown_with_the_host_verdict`                |
| a denied envelope with an unrecognised code fails closed                 | `a_denied_envelope_with_an_unrecognised_code_fails_closed`                 |
| a valid enrollment result still resolves                                 | `a_valid_enrollment_result_still_resolves`                                 |
| a link operation accepts a non-linked result only when told to expect it | `a_link_operation_accepts_a_non_linked_result_only_when_told_to_expect_it` |

## nearby-pairing.test.ts → src/nearby_pairing/tests.rs

| TypeScript                                                                         | Rust                                                                                 |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Nearby v1 constructs the effective 2048-bit group with g=2 and SHA-512             | `nearby_v1_constructs_the_effective_2048_bit_group_with_g_2_and_sha_512`             |
| matches every byte of the pre-correction v0.1.6 transcript                         | `matches_every_byte_of_the_pre_correction_v0_1_6_transcript`                         |
| mutual proofs work with the v0.1.6 defaulted suite: current host                   | `mutual_proofs_work_with_the_v0_1_6_defaulted_suite_current_host`                    |
| mutual proofs work with the v0.1.6 defaulted suite: current client                 | `mutual_proofs_work_with_the_v0_1_6_defaulted_suite_current_client`                  |
| fails closed at construction: missing group                                        | `fails_closed_at_construction_missing_group`                                         |
| fails closed at construction: wrong N bits                                         | `fails_closed_at_construction_wrong_n_bits`                                          |
| fails closed at construction: different 2048-bit N                                 | `fails_closed_at_construction_different_2048_bit_n`                                  |
| fails closed at construction: wrong g                                              | `fails_closed_at_construction_wrong_g`                                               |
| fails closed at construction: missing hash                                         | `fails_closed_at_construction_missing_hash`                                          |
| fails closed on first use: wrong hash                                              | `fails_closed_on_first_use_wrong_hash`                                               |
| fails closed on first use: hash failure                                            | `fails_closed_on_first_use_hash_failure`                                             |
| SRP verifies the code and host context in both directions without sending the code | `srp_verifies_the_code_and_host_context_in_both_directions_without_sending_the_code` |
| SRP rejects wrong code                                                             | `srp_rejects_wrong_code`                                                             |
| SRP rejects changed pin                                                            | `srp_rejects_changed_pin`                                                            |
| SRP rejects changed permissions                                                    | `srp_rejects_changed_permissions`                                                    |
| a forged host proof and a proof replayed into another session fail                 | `a_forged_host_proof_and_a_proof_replayed_into_another_session_fail`                 |
| rejects malformed public values before a proof (`"0"` × 768)                       | `rejects_malformed_public_values_before_a_proof_zero`                                |
| rejects malformed public values before a proof (`"f"` × 768)                       | `rejects_malformed_public_values_before_a_proof_above_modulus`                       |
| rejects malformed public values before a proof (`"a"` × 769)                       | `rejects_malformed_public_values_before_a_proof_too_long`                            |
| rejects malformed public values before a proof (`-1`)                              | `rejects_malformed_public_values_before_a_proof_negative`                            |
| rejects malformed public values before a proof (`NaN`)                             | `rejects_malformed_public_values_before_a_proof_not_a_number`                        |

How the mocked cases are adapted (same assertions, different seam):

- TypeScript mocks the `tssrp6a` module. Rust has no module to mock, so the construction
  cases pass an altered or missing group or hash to the suite constructor, and the first-use
  cases give it a wrong or failing hash function.
- TypeScript spies on salt and private value generation. Rust injects the random byte source.
- The construction check runs when the suite is built (first use), not at module import.
- "v0.1.6 defaulted suite" builds the second party from the library's default modulus, copied
  in its decimal form. Both parties run the Rust arithmetic; the transcript, recorded from
  v0.1.6, is what ties it to the old implementation.
- `Object.keys(client)` is `A, M1, verify` in TypeScript. Rust checks that the serialized keys
  are `A, M1`; `verify` is a method.

## calls-client.test.ts → tests/calls_client.rs

| TypeScript (`createCallsGatewayClient`)                                                | Rust                                                                                   |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| reads live account access for TURN only and retires it on sign-out                     | `reads_live_account_access_for_turn_only_and_retires_it_on_sign_out`                   |
| retains explicit operator authentication without reading account credentials           | `retains_explicit_operator_authentication_without_reading_account_credentials`         |
| never sends account access to an untrusted relay: `https://custom.example`             | `never_sends_account_access_to_an_untrusted_relay_custom_host`                         |
| never sends account access to an untrusted relay: `http://relay.lyrestudio.net`        | `never_sends_account_access_to_an_untrusted_relay_plain_http`                          |
| never sends account access to an untrusted relay: `https://relay.lyrestudio.net:444`   | `never_sends_account_access_to_an_untrusted_relay_other_port`                          |
| never sends account access to an untrusted relay: `https://relay.lyrestudio.net/other` | `never_sends_account_access_to_an_untrusted_relay_other_path`                          |
| never sends account access to an untrusted relay: `https://user@relay.lyrestudio.net`  | `never_sends_account_access_to_an_untrusted_relay_user_info`                           |
| strips only terminal slashes from long configured bases                                | `strips_only_terminal_slashes_from_long_configured_bases`                              |
| posts the offer to the worker gateway with the gateway token and normalizes the base   | `posts_the_offer_to_the_worker_gateway_with_the_gateway_token_and_normalizes_the_base` |
| accepts a full /calls base without doubling the segment                                | `accepts_a_full_calls_base_without_doubling_the_segment`                               |
| maps HTTP 503 to CALLS_UNCONFIGURED                                                    | `maps_http_503_to_calls_unconfigured`                                                  |
| maps HTTP 401 to CALLS_UNAUTHORIZED                                                    | `maps_http_401_to_calls_unauthorized`                                                  |
| maps HTTP 403 to CALLS_UNAUTHORIZED                                                    | `maps_http_403_to_calls_unauthorized`                                                  |
| maps HTTP 400 to CALLS_BAD_REQUEST                                                     | `maps_http_400_to_calls_bad_request`                                                   |
| maps HTTP 500 to CALLS_UPSTREAM_FAILED                                                 | `maps_http_500_to_calls_upstream_failed`                                               |
| rejects a response without a session id                                                | `rejects_a_response_without_a_session_id`                                              |
| reports unreachable when the transport throws and timeout when aborted                 | `reports_unreachable_when_the_transport_throws_and_timeout_when_aborted`               |
| routes tracks, renegotiate, trickle, and turn keys to their Calls paths                | `routes_tracks_renegotiate_trickle_and_turn_keys_to_their_calls_paths`                 |
| validates turn key responses                                                           | `validates_turn_key_responses`                                                         |

## Extra Rust tests

`testdata/ts-vectors.json` was produced by running the TypeScript modules with fixed seeds,
salts and ephemerals. It includes leading-zero salt, secret and proof values, and tweetnacl's
verdicts on malleable and degenerate signatures.
`testdata/nearby-pairing.transcript.json` is a copy of the TypeScript transcript.
