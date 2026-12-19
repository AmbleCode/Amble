//! `src/project-data-folder.test.ts`.

use std::io::{Error, ErrorKind};

use amble_protocol::logic::code::project_data_folder::{
    choose_project_data_directory, choose_tool_directory, project_data_path, project_data_paths,
    read_project_data,
};

/// TS: looks in .amble before .lyre
#[test]
fn looks_in_amble_before_the_legacy_folder() {
    assert_eq!(
        project_data_paths("project-brief.json"),
        [".amble/project-brief.json", ".lyre/project-brief.json"]
    );
    assert_eq!(project_data_path(".lyre", "x.json"), ".lyre/x.json");
}

/// TS: a file stays where it already lives and new files use .amble
#[test]
fn a_file_stays_where_it_lives() {
    assert_eq!(choose_project_data_directory(&[".lyre"]), ".lyre");
    assert_eq!(
        choose_project_data_directory(&[".amble", ".lyre"]),
        ".amble"
    );
    assert_eq!(choose_project_data_directory(&[]), ".amble");
}

/// TS: readProjectData falls through only on a missing file
#[test]
fn read_falls_through_only_on_a_missing_file() {
    let missing = || Error::new(ErrorKind::NotFound, "missing");
    let mut seen = Vec::new();
    let found = read_project_data("a.json", |path| {
        seen.push(path.to_owned());
        if path.starts_with(".amble") {
            Err(missing())
        } else {
            Ok(path.to_owned())
        }
    });
    assert_eq!(found.unwrap(), ".lyre/a.json");
    assert_eq!(seen, [".amble/a.json", ".lyre/a.json"]);
    let denied: Result<(), _> = read_project_data("a.json", |_| {
        Err(Error::new(ErrorKind::PermissionDenied, "denied"))
    });
    assert_eq!(denied.unwrap_err().kind(), ErrorKind::PermissionDenied);
    let absent: Result<(), _> = read_project_data("a.json", |_| Err(missing()));
    let error = absent.unwrap_err();
    assert_eq!(
        (error.kind(), error.to_string()),
        (ErrorKind::NotFound, "missing".to_owned())
    );
}

/// TS: a project with a .lyre toolchain keeps it and others use .amble
#[test]
fn a_legacy_toolchain_is_kept() {
    assert_eq!(choose_tool_directory(|_| false), ".amble");
    assert_eq!(choose_tool_directory(|p| p == ".lyre/tools"), ".lyre");
    assert_eq!(choose_tool_directory(|p| p == ".lyre/runtime"), ".lyre");
    assert_eq!(choose_tool_directory(|p| p == ".amble/tools"), ".amble");
}
