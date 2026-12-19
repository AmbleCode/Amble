use amble_protocol::logic::accounts::{slugify, validate_branch_slug};

#[test]
fn normalizes_display_names_to_lowercase_branch_slugs() {
    assert_eq!(slugify("My Feature"), "my-feature");
}

#[test]
fn collapses_punctuation_and_whitespace_to_a_single_hyphen() {
    assert_eq!(slugify("My___Feature! @#$ Next"), "my-feature-next");
}

#[test]
fn trims_leading_and_trailing_hyphens() {
    assert_eq!(slugify(" --- My Feature !!! "), "my-feature");
}

#[test]
fn enforces_the_50_character_slug_limit() {
    assert_eq!(slugify(&"a".repeat(60)), "a".repeat(50));
}

#[test]
fn validates_branch_slugs_with_clear_messages() {
    assert_eq!(validate_branch_slug("my-feature"), Ok(()));
    assert_eq!(validate_branch_slug(""), Err("Branch name cannot be empty"));
    assert_eq!(
        validate_branch_slug("My Feature"),
        Err("Branch name must contain only lowercase letters, numbers, hyphens, and forward slashes")
    );
    assert_eq!(
        validate_branch_slug("-my-feature"),
        Err("Branch name cannot start or end with a hyphen")
    );
}

#[test]
fn does_not_import_server_only_modules() {
    let source = include_str!("../../src/logic/accounts/text.rs");
    for module in ["std::fs", "std::path", "std::process", "std::net"] {
        assert!(!source.contains(module), "{module}");
    }
}
