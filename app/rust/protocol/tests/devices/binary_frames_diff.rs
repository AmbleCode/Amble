//! Counterpart of `binary-frames/diff.test.ts`.

use amble_protocol::logic::devices::transport::diff::*;
use amble_protocol::logic::devices::transport::frames::{
    decode_binary_frame, decode_plugin_frame, BinaryFrame,
};

fn begin(slot: u32, revision: u64, shas: [&str; 3], entries: Vec<DiffEntry>) -> DiffFrame {
    let [base, head, merge] = shas.map(str::to_owned);
    DiffFrame {
        slot,
        revision,
        payload: DiffPayload::Begin {
            base_revision: 0,
            base_sha: base,
            head_sha: head,
            merge_base_sha: merge,
            entries,
        },
    }
}

fn line(kind: DiffLineKind, content: &str, runs: Option<&[(Option<&str>, u64)]>) -> DiffStreamLine {
    DiffStreamLine {
        kind,
        content: content.into(),
        runs: runs.map(|runs| {
            runs.iter()
                .map(|(style, length)| DiffRun {
                    style: style.map(str::to_owned),
                    length: *length,
                })
                .collect()
        }),
    }
}

fn bodies(
    slot: u32,
    revision: u64,
    path: &str,
    range: [u64; 4],
    lines: Vec<DiffStreamLine>,
) -> DiffFrame {
    let [old_start, old_count, new_start, new_count] = range;
    DiffFrame {
        slot,
        revision,
        payload: DiffPayload::Bodies {
            files: vec![DiffBody {
                path: path.into(),
                hunks: vec![DiffStreamHunk {
                    old_start,
                    old_count,
                    new_start,
                    new_count,
                    lines,
                }],
            }],
        },
    }
}

fn roundtrip(frame: &DiffFrame) {
    let bytes = encode_diff_frame(frame).unwrap();
    assert_eq!(decode_diff_frame(&bytes).as_ref(), Ok(frame));
}

fn entry(path: &str, change: DiffChange, content: DiffContent, body: bool) -> DiffEntry {
    DiffEntry {
        path: path.into(),
        old_path: None,
        change,
        content,
        additions: 0,
        deletions: 0,
        body,
    }
}

#[test]
fn routes_diff_revisions_independently_of_plugin_frames() {
    let frame = begin(0, 1, ["", "", ""], vec![]);
    let bytes = encode_diff_frame(&frame).unwrap();
    assert_eq!(bytes, [64, 0, 1, 1, 0, 0, 0, 0, 0]);
    assert_eq!(decode_diff_frame(&bytes), Ok(frame.clone()));
    assert_eq!(
        decode_binary_frame(&bytes),
        Ok(Some(BinaryFrame::Diff(frame)))
    );
    assert_eq!(decode_plugin_frame(&bytes), None);
}

#[test]
fn roundtrips_unicode_runs_and_materializes_the_existing_file_shape() {
    let frame = bodies(
        255,
        128,
        "é.ts",
        [1, 1, 1, 1],
        vec![line(
            DiffLineKind::Add,
            // As in the TypeScript literal, "é" is decomposed: e followed by U+0301.
            "😀e\u{301}",
            Some(&[(Some("string"), 2), (None, 2)]),
        )],
    );
    let DiffPayload::Bodies { files } = &frame.payload else {
        unreachable!()
    };
    roundtrip(&frame);
    let file = materialize_diff_file(
        &DiffEntry {
            additions: 1,
            deletions: 1,
            ..entry("é.ts", DiffChange::Modified, DiffContent::Text, true)
        },
        Some(&files[0]),
        false,
    );
    assert_eq!(
        file.hunks[0].lines[0].tokens,
        Some(vec![
            DiffToken {
                text: "😀".into(),
                style: Some("string".into())
            },
            DiffToken {
                text: "e\u{301}".into(),
                style: None
            },
        ])
    );
}

#[test]
fn preserves_binary_additions_modifications_deletions_and_mode_only_text() {
    for change in [DiffChange::Added, DiffChange::Modified, DiffChange::Deleted] {
        let binary = entry("image.png", change, DiffContent::Binary, false);
        roundtrip(&begin(1, 1, ["", "", ""], vec![binary.clone()]));
        assert_eq!(
            materialize_diff_file(&binary, None, false),
            ParsedDiffFile {
                path: "image.png".into(),
                old_path: None,
                is_new: change == DiffChange::Added,
                is_deleted: change == DiffChange::Deleted,
                additions: 0,
                deletions: 0,
                status: DiffFileStatus::Binary,
                hunks: vec![],
            }
        );
    }
    let body = DiffBody {
        path: "script".into(),
        hunks: vec![],
    };
    assert_eq!(
        materialize_diff_file(
            &entry("script", DiffChange::Modified, DiffContent::Text, true),
            Some(&body),
            false
        ),
        ParsedDiffFile {
            path: "script".into(),
            old_path: None,
            is_new: false,
            is_deleted: false,
            additions: 0,
            deletions: 0,
            status: DiffFileStatus::Ok,
            hunks: vec![],
        }
    );
}

#[test]
fn rejects_every_truncated_prefix_unknown_version_trailing_data_and_invalid_coverage() {
    let end = DiffFrame {
        slot: 1,
        revision: 9_007_199_254_740_991,
        payload: DiffPayload::End {
            diff_too_large: true,
            omitted: vec!["a.ts".into()],
            error: Some(DiffError {
                code: DiffErrorCode::RefNotFound,
                message: "missing".into(),
            }),
        },
    };
    let bytes = encode_diff_frame(&end).unwrap();
    assert_eq!(decode_diff_frame(&bytes), Ok(end));
    for length in 0..bytes.len() {
        assert!(decode_diff_frame(&bytes[..length]).is_err(), "{length}");
    }
    let mut version = bytes.clone();
    version[2] = 2;
    assert!(decode_diff_frame(&version)
        .unwrap_err()
        .0
        .contains("version"));
    let mut trailing = bytes.clone();
    trailing.push(0);
    assert!(decode_diff_frame(&trailing)
        .unwrap_err()
        .0
        .contains("Trailing"));
    let uncovered = bodies(
        1,
        1,
        "x",
        [0, 0, 1, 1],
        vec![line(DiffLineKind::Add, "😀", Some(&[(None, 1)]))],
    );
    assert!(encode_diff_frame(&uncovered)
        .unwrap_err()
        .0
        .contains("cover"));
}

#[test]
fn uses_fixed_utf8_byte_vectors_while_runs_count_utf16_units() {
    let bytes: [u8; 25] = [
        65, 0, 1, 1, 1, 1, 120, 1, 0, 0, 1, 1, 1, 129, 7, 240, 159, 152, 128, 101, 204, 129, 1, 3,
        4,
    ];
    let content = "😀e\u{301}";
    let styled = |style| {
        bodies(
            0,
            1,
            "x",
            [0, 0, 1, 1],
            vec![line(DiffLineKind::Add, content, Some(&[(style, 4)]))],
        )
    };
    let frame = styled(Some("string"));
    assert_eq!(encode_diff_frame(&frame).unwrap(), bytes);
    assert_eq!(decode_diff_frame(&bytes), Ok(frame));
    let mut unknown_style = bytes;
    unknown_style[23] = 255;
    assert_eq!(decode_diff_frame(&unknown_style), Ok(styled(None)));
}

#[test]
fn roundtrips_generated_entry_lists_across_varint_boundaries() {
    for revision in [
        0,
        1,
        127,
        128,
        16383,
        16384,
        4_294_967_296,
        9_007_199_254_740_991,
    ] {
        let entries = (0..130_u64)
            .map(|index| DiffEntry {
                path: format!("src/{index}-😀.ts"),
                old_path: Some(format!("old/{index}.ts")),
                change: DiffChange::Renamed,
                content: DiffContent::Text,
                additions: index * 128,
                deletions: index,
                body: true,
            })
            .collect();
        roundtrip(&begin(255, revision, ["base", "head", "merge"], entries));
    }
}

#[test]
fn preserves_bom_prefixed_paths_and_source_lines_with_and_without_runs() {
    for highlight in [true, false] {
        let lines = [
            DiffLineKind::Add,
            DiffLineKind::Remove,
            DiffLineKind::Context,
        ]
        .map(|kind| {
            let runs: &[(Option<&str>, u64)] = &[(None, 6)];
            line(kind, "\u{feff}value", highlight.then_some(runs))
        })
        .to_vec();
        roundtrip(&bodies(0, 1, "\u{feff}bom.ts", [1, 1, 1, 1], lines));
    }
}

#[test]
fn roundtrips_a_review_frame_and_rejects_malformed_revisions() {
    let review = |branch: Option<&str>, snapshot: &str| DiffFrame {
        slot: 3,
        revision: 7,
        payload: DiffPayload::Review {
            branch: branch.map(str::to_owned),
            snapshot: snapshot.into(),
            files: vec![DiffReviewFile {
                path: "src/a.ts".into(),
                content_revision: "b".repeat(64),
            }],
        },
    };
    let revision = "a".repeat(64);
    let frame = review(None, &revision);
    roundtrip(&frame);
    assert_eq!(
        decode_binary_frame(&encode_diff_frame(&frame).unwrap()),
        Ok(Some(BinaryFrame::Diff(frame.clone())))
    );
    roundtrip(&review(Some("feature/x"), &revision));
    let short = encode_diff_frame(&review(None, "short")).unwrap();
    assert!(decode_diff_frame(&short)
        .unwrap_err()
        .0
        .contains("Invalid review revision"));
}

#[test]
fn roundtrips_diff_addition_and_diff_deletion_run_styles() {
    roundtrip(&bodies(
        0,
        1,
        "changes.diff",
        [1, 1, 1, 1],
        vec![
            line(
                DiffLineKind::Remove,
                "-old",
                Some(&[(Some("diffDeletion"), 4)]),
            ),
            line(
                DiffLineKind::Add,
                "+new",
                Some(&[(Some("diffAddition"), 4)]),
            ),
        ],
    ));
}
