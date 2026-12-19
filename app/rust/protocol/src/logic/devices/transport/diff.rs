//! `binary-frames/diff.ts`: the diff revision codec.

pub const DIFF_BEGIN: u8 = 0x40;
pub const DIFF_BODIES: u8 = 0x41;
pub const DIFF_END: u8 = 0x42;
pub const DIFF_REVIEW: u8 = 0x43;
pub const DIFF_OPCODES: [u8; 4] = [DIFF_BEGIN, DIFF_BODIES, DIFF_END, DIFF_REVIEW];

pub const DIFF_HIGHLIGHT_STYLES: [Option<&str>; 23] = [
    None,
    Some("keyword"),
    Some("comment"),
    Some("string"),
    Some("number"),
    Some("literal"),
    Some("function"),
    Some("definition"),
    Some("class"),
    Some("type"),
    Some("tag"),
    Some("attribute"),
    Some("property"),
    Some("variable"),
    Some("operator"),
    Some("punctuation"),
    Some("regexp"),
    Some("escape"),
    Some("meta"),
    Some("heading"),
    Some("link"),
    Some("diffAddition"),
    Some("diffDeletion"),
];

/// `Number.MAX_SAFE_INTEGER`.
const MAX_SAFE_INTEGER: u64 = (1 << 53) - 1;

macro_rules! wire_values {
    ($name:ident { $($variant:ident),* }) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq)]
        pub enum $name { $($variant),* }
        impl $name {
            const ALL: &'static [Self] = &[$(Self::$variant),*];
        }
    };
}

// Declaration order is the wire value.
wire_values!(DiffChange {
    Added,
    Modified,
    Deleted,
    Renamed
});
wire_values!(DiffContent { Text, Binary });
wire_values!(DiffLineKind {
    Context,
    Add,
    Remove,
    Header
});
wire_values!(DiffErrorCode {
    NotGitRepo,
    RefNotFound,
    InvalidCompare,
    TooManySubscriptions,
    Unknown
});

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiffEntry {
    pub path: String,
    pub old_path: Option<String>,
    pub change: DiffChange,
    pub content: DiffContent,
    pub additions: u64,
    pub deletions: u64,
    pub body: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiffRun {
    pub style: Option<String>,
    /// In UTF-16 units.
    pub length: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiffStreamLine {
    pub kind: DiffLineKind,
    pub content: String,
    pub runs: Option<Vec<DiffRun>>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiffStreamHunk {
    pub old_start: u64,
    pub old_count: u64,
    pub new_start: u64,
    pub new_count: u64,
    pub lines: Vec<DiffStreamLine>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiffBody {
    pub path: String,
    pub hunks: Vec<DiffStreamHunk>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiffError {
    pub code: DiffErrorCode,
    pub message: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiffReviewFile {
    pub path: String,
    pub content_revision: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DiffPayload {
    Begin {
        base_revision: u64,
        base_sha: String,
        head_sha: String,
        merge_base_sha: String,
        entries: Vec<DiffEntry>,
    },
    Bodies {
        files: Vec<DiffBody>,
    },
    End {
        diff_too_large: bool,
        omitted: Vec<String>,
        error: Option<DiffError>,
    },
    Review {
        branch: Option<String>,
        /// Snapshot identity, 64 lowercase hex characters.
        snapshot: String,
        files: Vec<DiffReviewFile>,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiffFrame {
    pub slot: u32,
    pub revision: u64,
    pub payload: DiffPayload,
}

impl DiffFrame {
    pub fn opcode(&self) -> u8 {
        match self.payload {
            DiffPayload::Begin { .. } => DIFF_BEGIN,
            DiffPayload::Bodies { .. } => DIFF_BODIES,
            DiffPayload::End { .. } => DIFF_END,
            DiffPayload::Review { .. } => DIFF_REVIEW,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct InvalidDiffFrame(pub &'static str);

impl std::fmt::Display for InvalidDiffFrame {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(self.0)
    }
}

impl std::error::Error for InvalidDiffFrame {}

type Result<T> = std::result::Result<T, InvalidDiffFrame>;

fn fail<T>(message: &'static str) -> Result<T> {
    Err(InvalidDiffFrame(message))
}

#[derive(Default)]
struct Writer {
    bytes: Vec<u8>,
}

impl Writer {
    fn byte(&mut self, value: u8) {
        self.bytes.push(value);
    }

    fn uint(&mut self, mut value: u64) -> Result<()> {
        if value > MAX_SAFE_INTEGER {
            return fail("Invalid unsigned integer");
        }
        loop {
            let next = (value % 128) as u8;
            value /= 128;
            self.byte(next + if value > 0 { 128 } else { 0 });
            if value == 0 {
                return Ok(());
            }
        }
    }

    fn count(&mut self, value: usize) -> Result<()> {
        self.uint(value as u64)
    }

    fn str(&mut self, value: &str) -> Result<()> {
        self.count(value.len())?;
        self.bytes.extend_from_slice(value.as_bytes());
        Ok(())
    }
}

struct Reader<'a> {
    bytes: &'a [u8],
    offset: usize,
}

impl Reader<'_> {
    fn byte(&mut self) -> Result<u8> {
        let Some(byte) = self.bytes.get(self.offset) else {
            return fail("Truncated diff frame");
        };
        self.offset += 1;
        Ok(*byte)
    }

    fn uint(&mut self) -> Result<u64> {
        let mut value: u64 = 0;
        for index in 0..8 {
            let byte = self.byte()?;
            value += u64::from(byte & 127) << (7 * index);
            if value > MAX_SAFE_INTEGER {
                return fail("Integer overflow");
            }
            if byte < 128 {
                return Ok(value);
            }
        }
        fail("Invalid varint")
    }

    /// A count or size, which can never exceed the bytes left.
    fn count(&mut self) -> Result<usize> {
        let value = self.uint()?;
        if value > (self.bytes.len() - self.offset) as u64 {
            return fail("Count exceeds frame");
        }
        Ok(value as usize)
    }

    /// Unlike the other decoders, this one keeps a leading BOM.
    fn str(&mut self) -> Result<String> {
        let size = self.count()?;
        let start = self.offset;
        self.offset += size;
        String::from_utf8(self.bytes[start..self.offset].to_vec())
            .or_else(|_| fail("Invalid UTF-8"))
    }

    fn value<T: Copy>(&mut self, values: &[T]) -> Result<T> {
        let index = usize::from(self.byte()?);
        enum_at(values, index)
    }
}

fn enum_at<T: Copy>(values: &[T], index: usize) -> Result<T> {
    values
        .get(index)
        .copied()
        .ok_or(InvalidDiffFrame("Unknown enum value"))
}

fn utf16_length(text: &str) -> u64 {
    text.encode_utf16().count() as u64
}

fn validate_runs(line: &DiffStreamLine) -> Result<()> {
    let Some(runs) = &line.runs else {
        return Ok(());
    };
    let mut length: u64 = 0;
    for run in runs {
        if run.length == 0 || run.length > MAX_SAFE_INTEGER {
            return fail("Invalid run length");
        }
        length = length.saturating_add(run.length);
    }
    if length != utf16_length(&line.content) {
        return fail("Runs do not cover line");
    }
    Ok(())
}

fn write_line(writer: &mut Writer, line: &DiffStreamLine) -> Result<()> {
    validate_runs(line)?;
    writer.byte(line.kind as u8 | if line.runs.is_some() { 128 } else { 0 });
    writer.str(&line.content)?;
    let runs = line.runs.as_deref().unwrap_or_default();
    writer.count(runs.len())?;
    for run in runs {
        // An unknown style is sent as no style.
        let style = DIFF_HIGHLIGHT_STYLES
            .iter()
            .position(|style| *style == run.style.as_deref());
        writer.byte(style.unwrap_or(0) as u8);
        writer.uint(run.length)?;
    }
    Ok(())
}

fn read_line(reader: &mut Reader<'_>) -> Result<DiffStreamLine> {
    let flags = reader.byte()?;
    let kind = enum_at(DiffLineKind::ALL, usize::from(flags & 127))?;
    let content = reader.str()?;
    let count = reader.count()?;
    let mut runs = Vec::new();
    for _ in 0..count {
        let style = DIFF_HIGHLIGHT_STYLES
            .get(usize::from(reader.byte()?))
            .copied()
            .flatten()
            .map(str::to_owned);
        runs.push(DiffRun {
            style,
            length: reader.uint()?,
        });
    }
    if flags & 128 == 0 {
        if count > 0 {
            return fail("Runs without flag");
        }
        return Ok(DiffStreamLine {
            kind,
            content,
            runs: None,
        });
    }
    let line = DiffStreamLine {
        kind,
        content,
        runs: Some(runs),
    };
    validate_runs(&line)?;
    Ok(line)
}

pub fn encode_diff_frame(frame: &DiffFrame) -> Result<Vec<u8>> {
    let mut writer = Writer::default();
    writer.byte(frame.opcode());
    let Ok(slot) = u8::try_from(frame.slot) else {
        return fail("Invalid byte");
    };
    writer.byte(slot);
    writer.byte(1);
    writer.uint(frame.revision)?;
    match &frame.payload {
        DiffPayload::Begin {
            base_revision,
            base_sha,
            head_sha,
            merge_base_sha,
            entries,
        } => {
            writer.uint(*base_revision)?;
            writer.str(base_sha)?;
            writer.str(head_sha)?;
            writer.str(merge_base_sha)?;
            writer.count(entries.len())?;
            for entry in entries {
                if entry.content == DiffContent::Binary && entry.body {
                    return fail("Binary entry has a body");
                }
                writer.str(&entry.path)?;
                writer.str(entry.old_path.as_deref().unwrap_or(""))?;
                writer.byte(entry.change as u8);
                writer.byte(entry.content as u8);
                writer.uint(entry.additions)?;
                writer.uint(entry.deletions)?;
                writer.byte(u8::from(entry.body));
            }
        }
        DiffPayload::Bodies { files } => {
            writer.count(files.len())?;
            for file in files {
                writer.str(&file.path)?;
                writer.count(file.hunks.len())?;
                for hunk in &file.hunks {
                    writer.uint(hunk.old_start)?;
                    writer.uint(hunk.old_count)?;
                    writer.uint(hunk.new_start)?;
                    writer.uint(hunk.new_count)?;
                    writer.count(hunk.lines.len())?;
                    for line in &hunk.lines {
                        write_line(&mut writer, line)?;
                    }
                }
            }
        }
        DiffPayload::Review {
            branch,
            snapshot,
            files,
        } => {
            writer.byte(u8::from(branch.is_some()));
            writer.str(branch.as_deref().unwrap_or(""))?;
            writer.str(snapshot)?;
            writer.count(files.len())?;
            for file in files {
                writer.str(&file.path)?;
                writer.str(&file.content_revision)?;
            }
        }
        DiffPayload::End {
            diff_too_large,
            omitted,
            error,
        } => {
            writer.byte(u8::from(*diff_too_large));
            writer.count(omitted.len())?;
            for path in omitted {
                writer.str(path)?;
            }
            // Zero means no error.
            writer.byte(error.as_ref().map_or(0, |error| error.code as u8 + 1));
            writer.str(error.as_ref().map_or("", |error| &error.message))?;
        }
    }
    Ok(writer.bytes)
}

fn is_revision(text: &str) -> bool {
    text.len() == 64 && text.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn read_review(reader: &mut Reader<'_>) -> Result<DiffPayload> {
    let has_branch = reader.byte()?;
    if has_branch > 1 {
        return fail("Unknown flags");
    }
    let branch = reader.str()?;
    let snapshot = reader.str()?;
    if !is_revision(&snapshot) {
        return fail("Invalid review revision");
    }
    let count = reader.count()?;
    let mut files = Vec::new();
    for _ in 0..count {
        let path = reader.str()?;
        let content_revision = reader.str()?;
        if !is_revision(&content_revision) {
            return fail("Invalid content revision");
        }
        files.push(DiffReviewFile {
            path,
            content_revision,
        });
    }
    Ok(DiffPayload::Review {
        branch: (has_branch == 1).then_some(branch),
        snapshot,
        files,
    })
}

fn read_begin(reader: &mut Reader<'_>) -> Result<DiffPayload> {
    let base_revision = reader.uint()?;
    let base_sha = reader.str()?;
    let head_sha = reader.str()?;
    let merge_base_sha = reader.str()?;
    let count = reader.count()?;
    let mut entries = Vec::new();
    for _ in 0..count {
        let path = reader.str()?;
        let old_path = Some(reader.str()?).filter(|path| !path.is_empty());
        let change = reader.value(DiffChange::ALL)?;
        let content = reader.value(DiffContent::ALL)?;
        let additions = reader.uint()?;
        let deletions = reader.uint()?;
        let body = reader.byte()?;
        if body > 1 || (content == DiffContent::Binary && body != 0) {
            return fail("Invalid entry body");
        }
        entries.push(DiffEntry {
            path,
            old_path,
            change,
            content,
            additions,
            deletions,
            body: body == 1,
        });
    }
    Ok(DiffPayload::Begin {
        base_revision,
        base_sha,
        head_sha,
        merge_base_sha,
        entries,
    })
}

fn read_bodies(reader: &mut Reader<'_>) -> Result<DiffPayload> {
    let count = reader.count()?;
    let mut files = Vec::new();
    for _ in 0..count {
        let path = reader.str()?;
        let hunk_count = reader.count()?;
        let mut hunks = Vec::new();
        for _ in 0..hunk_count {
            let old_start = reader.uint()?;
            let old_count = reader.uint()?;
            let new_start = reader.uint()?;
            let new_count = reader.uint()?;
            let line_count = reader.count()?;
            let mut lines = Vec::new();
            for _ in 0..line_count {
                lines.push(read_line(reader)?);
            }
            hunks.push(DiffStreamHunk {
                old_start,
                old_count,
                new_start,
                new_count,
                lines,
            });
        }
        files.push(DiffBody { path, hunks });
    }
    Ok(DiffPayload::Bodies { files })
}

fn read_end(reader: &mut Reader<'_>) -> Result<DiffPayload> {
    let flags = reader.byte()?;
    if flags > 1 {
        return fail("Unknown flags");
    }
    let count = reader.count()?;
    let mut omitted = Vec::new();
    for _ in 0..count {
        omitted.push(reader.str()?);
    }
    let code = match usize::from(reader.byte()?) {
        0 => None,
        index => Some(enum_at(DiffErrorCode::ALL, index - 1)?),
    };
    let message = reader.str()?;
    Ok(DiffPayload::End {
        diff_too_large: flags == 1,
        omitted,
        error: code.map(|code| DiffError { code, message }),
    })
}

pub fn decode_diff_frame(bytes: &[u8]) -> Result<DiffFrame> {
    let mut reader = Reader { bytes, offset: 0 };
    let opcode = reader.byte()?;
    let slot = u32::from(reader.byte()?);
    if reader.byte()? != 1 {
        return fail("Unknown diff version");
    }
    let revision = reader.uint()?;
    let payload = match opcode {
        DIFF_BEGIN => read_begin(&mut reader)?,
        DIFF_BODIES => read_bodies(&mut reader)?,
        DIFF_REVIEW => read_review(&mut reader)?,
        DIFF_END => read_end(&mut reader)?,
        _ => return fail("Unknown diff opcode"),
    };
    if reader.offset != bytes.len() {
        return fail("Trailing bytes");
    }
    Ok(DiffFrame {
        slot,
        revision,
        payload,
    })
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiffToken {
    pub text: String,
    pub style: Option<String>,
}

/// A run boundary inside a surrogate pair yields U+FFFD here; JavaScript keeps the halves.
pub fn runs_to_tokens(line: &DiffStreamLine) -> Vec<DiffToken> {
    let units: Vec<u16> = line.content.encode_utf16().collect();
    let clamp = |at: u64| usize::try_from(at).map_or(units.len(), |at| at.min(units.len()));
    let mut offset: u64 = 0;
    line.runs
        .iter()
        .flatten()
        .map(|run| {
            let start = clamp(offset);
            offset = offset.saturating_add(run.length);
            DiffToken {
                text: String::from_utf16_lossy(&units[start..clamp(offset)]),
                style: run.style.clone(),
            }
        })
        .collect()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DiffFileStatus {
    Ok,
    Binary,
    TooLarge,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedDiffLine {
    pub kind: DiffLineKind,
    pub content: String,
    pub tokens: Option<Vec<DiffToken>>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedDiffHunk {
    pub old_start: u64,
    pub old_count: u64,
    pub new_start: u64,
    pub new_count: u64,
    pub lines: Vec<ParsedDiffLine>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedDiffFile {
    pub path: String,
    pub old_path: Option<String>,
    pub is_new: bool,
    pub is_deleted: bool,
    pub additions: u64,
    pub deletions: u64,
    pub hunks: Vec<ParsedDiffHunk>,
    pub status: DiffFileStatus,
}

pub fn materialize_diff_file(
    entry: &DiffEntry,
    body: Option<&DiffBody>,
    omitted: bool,
) -> ParsedDiffFile {
    let status = if entry.content == DiffContent::Binary {
        DiffFileStatus::Binary
    } else if omitted {
        DiffFileStatus::TooLarge
    } else {
        DiffFileStatus::Ok
    };
    let line = |line: &DiffStreamLine| ParsedDiffLine {
        kind: line.kind,
        content: line.content.clone(),
        tokens: line.runs.as_ref().map(|_| runs_to_tokens(line)),
    };
    let hunks = body
        .into_iter()
        .flat_map(|body| &body.hunks)
        .map(|hunk| ParsedDiffHunk {
            old_start: hunk.old_start,
            old_count: hunk.old_count,
            new_start: hunk.new_start,
            new_count: hunk.new_count,
            lines: hunk.lines.iter().map(line).collect(),
        })
        .collect();
    ParsedDiffFile {
        path: entry.path.clone(),
        old_path: entry.old_path.clone(),
        is_new: entry.change == DiffChange::Added,
        is_deleted: entry.change == DiffChange::Deleted,
        additions: entry.additions,
        deletions: entry.deletions,
        hunks,
        status,
    }
}
