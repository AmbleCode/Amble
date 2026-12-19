//! The invitation expiry rules of `src/team-access.ts`. Times are milliseconds.

pub const TEAM_INVITE_EXPIRY_MAX_MS: u64 = 30 * 24 * 60 * 60 * 1000;

/// An expiry that is not a finite time has expired.
pub fn is_team_invite_expired(expires_at: f64, now: f64) -> bool {
    !expires_at.is_finite() || now >= expires_at
}

pub fn team_invite_expiry_from_now(expires_in_ms: f64, now: f64) -> f64 {
    now + expires_in_ms
}
