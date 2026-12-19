//! `src/project-data-folder.ts`: the host-owned project data folder (ADR 0117).

use std::io;

pub const PROJECT_DATA_DIRECTORY: &str = ".amble";
/// COMPAT(amble-project-folder): read and keep writing existing files; remove after 2027-06-30.
pub const LEGACY_PROJECT_DATA_DIRECTORY: &str = ".lyre";
/// Lookup order: the current folder wins when both hold the file.
pub const PROJECT_DATA_DIRECTORIES: [&str; 2] =
    [PROJECT_DATA_DIRECTORY, LEGACY_PROJECT_DATA_DIRECTORY];

pub fn project_data_path(directory: &str, relative_path: &str) -> String {
    format!("{directory}/{relative_path}")
}

pub fn project_data_paths(relative_path: &str) -> [String; 2] {
    PROJECT_DATA_DIRECTORIES.map(|directory| project_data_path(directory, relative_path))
}

/// The folder that holds a data file, or the current one when the file is new.
pub fn choose_project_data_directory(existing: &[&str]) -> &'static str {
    PROJECT_DATA_DIRECTORIES
        .into_iter()
        .find(|directory| existing.contains(directory))
        .unwrap_or(PROJECT_DATA_DIRECTORY)
}

/// Runs `read` under each data folder; only a missing file moves on to the next.
pub fn read_project_data<T>(
    relative_path: &str,
    mut read: impl FnMut(&str) -> io::Result<T>,
) -> io::Result<T> {
    let [current, legacy] = project_data_paths(relative_path);
    match read(&current) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => read(&legacy),
        result => result,
    }
}

/// The folder of a project's regenerable toolchain: the legacy one only if already in use.
pub fn choose_tool_directory(exists: impl Fn(&str) -> bool) -> &'static str {
    let used = ["tools", "runtime"]
        .iter()
        .any(|name| exists(&project_data_path(LEGACY_PROJECT_DATA_DIRECTORY, name)));
    if used {
        LEGACY_PROJECT_DATA_DIRECTORY
    } else {
        PROJECT_DATA_DIRECTORY
    }
}
