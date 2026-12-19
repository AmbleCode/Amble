//! `src/plugin-overview.ts`: which destinations author-controlled Markdown may link to.

use url::Url;

/// `pluginOverviewUrl`: the value itself when it is a plain `https://` destination.
pub fn plugin_overview_url(value: &str) -> Option<&str> {
    let after_scheme = value
        .get(..8)
        .filter(|scheme| scheme.eq_ignore_ascii_case("https://"))
        .and_then(|_| value[8..].chars().next())?;
    // URL parsers discard controls and normalize backslashes; reject those ambiguous spellings.
    if matches!(after_scheme, '/' | '?' | '#')
        || value
            .chars()
            .any(|c| c <= ' ' || c == '\u{7f}' || c == '\\')
    {
        return None;
    }
    let url = Url::parse(value).ok()?;
    (url.scheme() == "https"
        && url.host_str().is_some_and(|host| !host.is_empty())
        && url.username().is_empty()
        && url.password().is_none_or(str::is_empty))
    .then_some(value)
}
