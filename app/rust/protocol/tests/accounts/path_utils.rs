use amble_protocol::logic::accounts::{
    is_unc_path_within_root, parse_local_image_path, parse_unc_path, relative_unc_path,
    strip_local_image_query_and_fragment, LocalImagePath, UncPath,
};

#[test]
fn normalizes_local_drive_paths_and_local_drive_file_uris() {
    let drive = LocalImagePath::Drive("C:/foo/bar.png".into());
    for source in [
        "C:\\foo\\bar.png",
        "\\\\?\\C:\\foo\\bar.png",
        "file:///C:/foo/bar.png",
    ] {
        assert_eq!(
            parse_local_image_path(source),
            Some(drive.clone()),
            "{source}"
        );
    }
    for (source, path) in [
        ("file:///tmp/chart.png?v=1#preview", "/tmp/chart.png"),
        (
            "file:///tmp/screenshot%231%3Fdraft.png?v=2#preview",
            "/tmp/screenshot#1?draft.png",
        ),
    ] {
        assert_eq!(
            parse_local_image_path(source),
            Some(LocalImagePath::Posix(path.into()))
        );
    }
}

#[test]
fn normalizes_unc_paths_and_host_based_file_uris() {
    let expected = LocalImagePath::Unc(UncPath {
        host: "wsl.localhost".into(),
        share: "Ubuntu".into(),
        segments: ["home", "me", "proj", "shot.png"]
            .map(String::from)
            .to_vec(),
        canonical: "\\\\wsl.localhost\\Ubuntu\\home\\me\\proj\\shot.png".into(),
    });
    for source in [
        "\\\\wsl.localhost\\Ubuntu\\home\\me\\proj\\shot.png",
        "//wsl.localhost/Ubuntu/home/me/proj/shot.png",
        "\\\\?\\UNC\\wsl.localhost\\Ubuntu\\home\\me\\proj\\shot.png",
        "file://wsl.localhost/Ubuntu/home/me/proj/shot.png",
        "file:////wsl.localhost/Ubuntu/home/me/proj/shot.png",
        "file:///\\\\wsl.localhost\\Ubuntu\\home\\me\\proj\\shot.png",
    ] {
        assert_eq!(
            parse_local_image_path(source),
            Some(expected.clone()),
            "{source}"
        );
    }
}

#[test]
fn rejects_device_paths_malformed_file_uris_and_share_escaping_unc() {
    for source in [
        "\\\\.\\pipe\\foo",
        "//./pipe/foo",
        "\\\\?\\Volume{01234567-89ab-cdef-0123-456789abcdef}\\x.png",
        "\\\\?\\Volume{01234567-89ab-cdef-0123-456789abcdef}",
        "\\\\?\\GLOBALROOT\\Device\\HarddiskVolume1\\x.png",
        "file://./pipe/foo",
        "file:///\\\\.\\pipe\\foo",
        "file:///\\\\?\\Volume{01234567-89ab-cdef-0123-456789abcdef}\\x.png",
        "file://host",
        "file:/tmp/x.png",
        "\\\\host\\share\\..\\outside.png",
    ] {
        assert_eq!(parse_local_image_path(source), None, "{source}");
    }
}

const ROOT: &str = "\\\\wsl.localhost\\Ubuntu\\home\\me\\proj";

#[test]
fn matches_unc_paths_inside_the_workspace_root_across_slash_and_prefix_forms() {
    let extended = "\\\\?\\UNC\\wsl.localhost\\Ubuntu\\home\\me\\proj";
    let inside =
        parse_unc_path("//WSL.LOCALHOST/ubuntu/home/me/proj/sub/../shot.png").expect("inside");
    assert!(is_unc_path_within_root(&inside, Some(ROOT)));
    assert!(is_unc_path_within_root(&inside, Some(extended)));
    assert_eq!(
        relative_unc_path(&inside, extended).as_deref(),
        Some("shot.png")
    );
}

#[test]
fn rejects_unc_paths_outside_the_workspace_root_or_on_non_unc_roots() {
    let parse = |path: &str| parse_unc_path(path).expect("UNC path");
    let sibling = parse("\\\\wsl.localhost\\Ubuntu\\home\\me\\proj2\\shot.png");
    let escaped = parse("\\\\wsl.localhost\\Ubuntu\\home\\me\\proj\\..\\other\\shot.png");
    let other_share = parse("\\\\other\\share\\shot.png");
    for candidate in [&sibling, &escaped, &other_share] {
        assert!(!is_unc_path_within_root(candidate, Some(ROOT)));
    }
    for root in [Some("C:/repo"), Some("/repo"), None] {
        assert!(!is_unc_path_within_root(&sibling, root), "{root:?}");
    }
}

#[test]
fn preserves_extended_length_prefixes_while_stripping_url_suffixes() {
    for (source, stripped) in [
        ("\\\\?\\C:\\foo\\bar.png?v=2#top", "\\\\?\\C:\\foo\\bar.png"),
        (
            "\\\\?\\UNC\\host\\share\\bar.png?v=2#top",
            "\\\\?\\UNC\\host\\share\\bar.png",
        ),
        (
            "./hero%23draft%3Fv.png?v=2#preview",
            "./hero%23draft%3Fv.png",
        ),
    ] {
        assert_eq!(strip_local_image_query_and_fragment(source), stripped);
    }
}
