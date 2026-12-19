//! `src/plugin-overview.test.ts`.

use amble_protocol::logic::code::plugin_overview::plugin_overview_url;

/// TS: leaves %s as text
#[test]
fn leaves_other_destinations_as_text() {
    // TypeScript's `undefined` case has no `&str` form; the signature already excludes it.
    for url in [
        "",
        "./docs",
        "../docs",
        "/login",
        "//example.com",
        "#section",
        "?login",
        "http://example.com",
        "mailto:hello@example.com",
        "ftp://example.com",
        "javascript:alert(1)",
        "data:image/png;base64,AAAA",
        "vbscript:msgbox(1)",
        "javascript&#58;alert(1)",
        "javascript%3Aalert(1)",
        "javascript%253Aalert(1)",
        "java\tscript:alert(1)",
        " https://example.com",
        "https://example.com\n",
        "https:example.com",
        "https:///example.com",
        "https://paseo.sh@evil.example",
        "https://example.com\\@evil.example",
        "https://",
    ] {
        assert_eq!(plugin_overview_url(url), None, "{url:?}");
    }
}

/// TS: allows %s without decoding it again
#[test]
fn allows_https_without_decoding() {
    for url in [
        "https://example.com/path?q=a&b=c#section",
        "HTTPS://example.com/path",
        "https://example.com/%3Cscript%3E",
    ] {
        assert_eq!(plugin_overview_url(url), Some(url));
    }
}
