# Binary test fixture provenance

These small archives are decoded from upstream libarchive uuencoded reference fixtures; no archived content is written to disk by the preview or tests. Regeneration: `node ../prepare-fixtures.mjs <this-directory>` from any working directory, using a full path to the script. Production never downloads these references.

- [RAR reference tests and copyright](https://github.com/libarchive/libarchive/blob/master/libarchive/test/test_read_format_rar.c): RAR4 stored/compressed, link denial, mixed encrypted member denial.
- [RAR5 reference tests and copyright](https://github.com/libarchive/libarchive/blob/master/libarchive/test/test_read_format_rar5.c): stored and compressed RAR5.
- [7Zip reference tests](https://github.com/libarchive/libarchive/blob/master/libarchive/test/test_read_format_7zip.c): LZMA1 and header-encrypted 7Z.

Libarchive test source and reference-data licensing follows upstream's file-specific notices and [COPYING](https://github.com/libarchive/libarchive/blob/master/COPYING). Root owns the central distribution notice audit. The copied fixtures are test assets, not executable library components.
