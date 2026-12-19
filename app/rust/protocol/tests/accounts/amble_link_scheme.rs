use amble_protocol::logic::accounts::canonical_amble_link_scheme;

#[test]
fn maps_an_amble_link_onto_the_emitted_lyre_form() {
    assert_eq!(
        canonical_amble_link_scheme("amble://owner-lan#pin=abc"),
        "lyre://owner-lan#pin=abc"
    );
}

#[test]
fn is_case_insensitive_for_the_scheme_and_preserves_the_rest_of_the_link() {
    assert_eq!(
        canonical_amble_link_scheme("AMBLE://pair#key=Value"),
        "lyre://pair#key=Value"
    );
}

#[test]
fn leaves_lyre_amble_foundation_and_non_link_text_untouched() {
    for value in [
        "lyre://owner-lan#pin=abc",
        "amble-foundation://account/callback",
        "https://app.amblecode.com/#offer=one",
        "{\"kind\":\"lyre-owner-lan-v1\"}",
    ] {
        assert_eq!(canonical_amble_link_scheme(value), value);
    }
}

#[test]
fn only_rewrites_the_scheme_prefix_not_a_later_amble_substring() {
    let link = "lyre://h/note?text=amble%3A%2F%2Fx";
    assert_eq!(canonical_amble_link_scheme(link), link);
}
