//! `src/file-media.ts`: one HTTP byte range, bounded against the pinned media size.

const MAX_SAFE_INTEGER: u64 = (1 << 53) - 1;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MediaResponse {
    pub status: u16,
    pub start: u64,
    pub length: u64,
    pub content_range: Option<String>,
}

/// `fileMediaResponse`. A size beyond JavaScript's safe integers is `DOWNLOAD_DENIED`.
pub fn file_media_response(size: u64, range: Option<&str>) -> Result<MediaResponse, &'static str> {
    if size > MAX_SAFE_INTEGER {
        return Err("DOWNLOAD_DENIED");
    }
    let Some(range) = range else {
        return Ok(MediaResponse {
            status: 200,
            start: 0,
            length: size,
            content_range: None,
        });
    };
    Ok(partial(size, range).unwrap_or_else(|| MediaResponse {
        status: 416,
        start: 0,
        length: 0,
        content_range: Some(format!("bytes */{size}")),
    }))
}

fn partial(size: u64, range: &str) -> Option<MediaResponse> {
    let (first, last) = range.strip_prefix("bytes=")?.split_once('-')?;
    // `Some(None)` is an omitted bound; `None` refuses the whole header.
    let bound = |digits: &str| -> Option<Option<u64>> {
        if digits.is_empty() {
            return Some(None);
        }
        if !digits.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        digits
            .parse()
            .ok()
            .filter(|number| *number <= MAX_SAFE_INTEGER)
            .map(Some)
    };
    let (first, last) = (bound(first)?, bound(last)?);
    if size == 0 {
        return None;
    }
    let (start, end) = match (first, last) {
        (None, None) => return None,
        (None, Some(suffix)) => (size.saturating_sub(suffix), size - 1),
        (Some(first), last) => (first, last.map_or(size - 1, |last| last.min(size - 1))),
    };
    (start < size && start <= end).then(|| MediaResponse {
        status: 206,
        start,
        length: end - start + 1,
        content_range: Some(format!("bytes {start}-{end}/{size}")),
    })
}
