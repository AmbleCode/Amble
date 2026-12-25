# Test mapping

TypeScript paths are under `app/packages/relay/src/`; Rust paths are under
`app/rust/relay-noise/tests/`.

## `noise/noise.test.ts` → `noise.rs`

| TypeScript test                                                            | Rust test                                                                    |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| matches vector from …/cacophony.txt                                        | `matches_vector_from_cacophony`                                              |
| matches vector from …/noise-c-basic.txt                                    | `matches_vector_from_noise_c_basic`                                          |
| rejects a replayed, reflected, or out-of-order transport message           | `rejects_a_replayed_reflected_or_out_of_order_transport_message`             |
| a recorded first message cannot derive the keys of a fresh responder       | `a_recorded_first_message_cannot_derive_the_keys_of_a_fresh_responder`       |
| rejects a low-order remote ephemeral and a wrong responder key             | `rejects_a_low_order_remote_ephemeral_and_a_wrong_responder_key`             |
| stops at the last nonce in both directions and keeps state on a failed tag | `stops_at_the_last_nonce_in_both_directions_and_keeps_state_on_a_failed_tag` |
| refuses to proceed out of turn or after completion                         | `refuses_to_proceed_out_of_turn_or_after_completion`                         |

## `protected-records.test.ts` → `protected_records.rs`

| TypeScript test                                                                   | Rust test                                                                           |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| round-trips empty text                                                            | `round_trips_empty_text`                                                            |
| round-trips empty binary                                                          | `round_trips_empty_binary`                                                          |
| round-trips small binary                                                          | `round_trips_small_binary`                                                          |
| round-trips exactly one chunk                                                     | `round_trips_exactly_one_chunk`                                                     |
| round-trips one byte over a chunk                                                 | `round_trips_one_byte_over_a_chunk`                                                 |
| round-trips exact multiple of chunks                                              | `round_trips_exact_multiple_of_chunks`                                              |
| round-trips three and a bit chunks                                                | `round_trips_three_and_a_bit_chunks`                                                |
| rejects two valid records concatenated into one message                           | `rejects_two_valid_records_concatenated_into_one_message`                           |
| rejects a multi-chunk record split across messages                                | `rejects_a_multi_chunk_record_split_across_messages`                                |
| rejects a record whose complete final chunk is removed                            | `rejects_a_record_whose_complete_final_chunk_is_removed`                            |
| rejects zero chunks and trailing bytes                                            | `rejects_zero_chunks_and_trailing_bytes`                                            |
| rejects an extra zero-byte FINAL chunk after an exact-multiple frame              | `rejects_an_extra_zero_byte_final_chunk_after_an_exact_multiple_frame`              |
| rejects reserved flags, invalid kind, changed kind, and changed total length      | `rejects_reserved_flags_invalid_kind_changed_kind_and_changed_total_length`         |
| rejects a tampered chunk without advancing past it, and later chunks never escape | `rejects_a_tampered_chunk_without_advancing_past_it_and_later_chunks_never_escape`  |
| rejects a record whose header claims more bytes than it carries before allocating | `rejects_a_record_whose_header_claims_more_bytes_than_it_carries_before_allocating` |
| a record delivered twice fails the second time                                    | `a_record_delivered_twice_fails_the_second_time`                                    |

The Rust tests also assert the exact error message where TypeScript only checks
the error class. The allocation bound counts bytes requested from the Rust
allocator on the test thread, in place of `process.memoryUsage().arrayBuffers`.

## Rust-only tests

| Rust test                                                                     | Covers                                                          |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `noise.rs`: `rejects_bad_key_lengths_and_message_sizes`                       | Key length, the 65535-byte handshake limit, truncated handshake |
| `noise.rs`: `a_cleared_cipher_fails_closed_and_an_unkeyed_one_passes_through` | Behaviour after `clear` (differs from TypeScript)               |
| `ts_vectors.rs`: `record_lengths_match_typescript`                            | `protected_record_byte_length`                                  |
| `ts_vectors.rs`: `encoded_records_match_typescript_bytes`                     | Record bytes, including nonce layout and exhaustion range       |
| `ts_vectors.rs`: `malformed_records_fail_like_typescript`                     | Error message and receive counter for each rejection            |

Regenerate `fixtures/protected-records.json` from the `app` directory:

```
node --import tsx rust/relay-noise/fixtures/generate-protected-records.mjs
```
