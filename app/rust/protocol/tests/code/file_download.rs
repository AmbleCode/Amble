//! `src/file-download.test.ts`.

use amble_protocol::generated::file_download::{
    FILE_DOWNLOAD_REQUEST_SCHEMA as REQUEST, FILE_DOWNLOAD_RESULT_SCHEMA as RESULT,
};
use serde_json::json;

use crate::support::*;

/// `DOWNLOAD_CHUNK_BYTES` in the TypeScript.
pub const DOWNLOAD_CHUNK_BYTES: usize = 192 * 1024;

/// TS: download RPC bounds identifiers, offsets and chunks
#[test]
fn download_rpc_bounds_identifiers_offsets_and_chunks() {
    for command in [
        json!({ "action": "open", "token": "x".repeat(129) }),
        json!({ "action": "read", "transferId": "id", "offset": -1 }),
        // Number.MAX_SAFE_INTEGER + 1
        json!({ "action": "read", "transferId": "id", "offset": 9_007_199_254_740_992_u64 }),
    ] {
        assert_rejects(
            &REQUEST,
            &json!({ "type": "file.download.request", "requestId": "id", "command": command }),
        );
    }
    assert_rejects(
        &RESULT,
        &json!({
            "status": "chunk", "transferId": "id", "offset": 0,
            "data": "x".repeat(DOWNLOAD_CHUNK_BYTES * 4 / 3 + 1),
        }),
    );
}
