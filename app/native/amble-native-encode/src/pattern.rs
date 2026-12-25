//! Synthetic test patterns and the PQ (SMPTE ST 2084) transfer function.
//! Pure functions, no GPU: the format maths is unit-tested on any machine.

const M1: f64 = 2610.0 / 16384.0;
const M2: f64 = 2523.0 / 4096.0 * 128.0;
const C1: f64 = 3424.0 / 4096.0;
const C2: f64 = 2413.0 / 4096.0 * 32.0;
const C3: f64 = 2392.0 / 4096.0 * 32.0;

/// Inverse EOTF: absolute luminance in nits (0..=10000) to a PQ signal value (0..=1).
pub fn pq_from_nits(nits: f64) -> f64 {
    let y = (nits / 10_000.0).clamp(0.0, 1.0);
    let p = y.powf(M1);
    ((C1 + C2 * p) / (1.0 + C3 * p)).powf(M2)
}

/// EOTF: PQ signal value (0..=1) to absolute luminance in nits.
#[allow(dead_code)] // used by the unit tests and the verifier
pub fn nits_from_pq(signal: f64) -> f64 {
    let e = signal.clamp(0.0, 1.0).powf(1.0 / M2);
    let num = (e - C1).max(0.0);
    let den = C2 - C3 * e;
    10_000.0 * (num / den).powf(1.0 / M1)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Pattern {
    /// 10-bit sRGB-like ramp and bars (BT.709, gamma): proves 10-bit precision without HDR.
    Sdr10,
    /// PQ-coded BT.2020 ramp to 1000 nits and bars (BT.2020, ST 2084): the HDR test pattern.
    Pq,
}

/// Packs 10-bit components into DXGI_FORMAT_R10G10B10A2_UNORM (R in the low bits).
pub fn pack_r10g10b10a2(r: u32, g: u32, b: u32) -> u32 {
    (r & 0x3ff) | ((g & 0x3ff) << 10) | ((b & 0x3ff) << 20) | (3 << 30)
}

fn code(v: f64) -> u32 {
    (v.clamp(0.0, 1.0) * 1023.0).round() as u32
}

/// One frame of the pattern as R10G10B10A2 pixels, row-major. `frame` moves a white marker so
/// consecutive frames differ.
pub fn render(pattern: Pattern, width: u32, height: u32, frame: u32) -> Vec<u32> {
    let mut px = vec![0u32; (width * height) as usize];
    let ramp_rows = height * 6 / 10;
    let marker = 48u32.min(width / 8).max(2);
    let marker_x = (frame * 7) % (width.saturating_sub(marker).max(1));
    let marker_white = match pattern {
        Pattern::Sdr10 => code(1.0),
        Pattern::Pq => code(pq_from_nits(1000.0)),
    };
    // 75% bars: white, yellow, cyan, green, magenta, red, blue, black.
    let bars: [(f64, f64, f64); 8] = [
        (1.0, 1.0, 1.0),
        (1.0, 1.0, 0.0),
        (0.0, 1.0, 1.0),
        (0.0, 1.0, 0.0),
        (1.0, 0.0, 1.0),
        (1.0, 0.0, 0.0),
        (0.0, 0.0, 1.0),
        (0.0, 0.0, 0.0),
    ];
    for y in 0..height {
        for x in 0..width {
            let (r, g, b) = if y < ramp_rows {
                let t = x as f64 / (width - 1).max(1) as f64;
                let v = match pattern {
                    Pattern::Sdr10 => t,
                    Pattern::Pq => pq_from_nits(t * 1000.0),
                };
                let c = code(v);
                (c, c, c)
            } else {
                let (br, bg, bb) = bars[((x as usize) * 8 / width as usize).min(7)];
                let level = match pattern {
                    Pattern::Sdr10 => 0.75,
                    Pattern::Pq => pq_from_nits(203.0), // reference white
                };
                (code(br * level), code(bg * level), code(bb * level))
            };
            let in_marker =
                y >= ramp_rows && y < ramp_rows + marker && x >= marker_x && x < marker_x + marker;
            px[(y * width + x) as usize] = if in_marker {
                pack_r10g10b10a2(marker_white, marker_white, marker_white)
            } else {
                pack_r10g10b10a2(r, g, b)
            };
        }
    }
    px
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pq_endpoints_and_reference_white() {
        assert!(pq_from_nits(0.0) < 1e-6);
        assert!((pq_from_nits(10_000.0) - 1.0).abs() < 1e-9);
        // BT.2408: 203 nit reference white sits at about 58% of the PQ range.
        let w = pq_from_nits(203.0);
        assert!((w - 0.58).abs() < 0.01, "got {w}");
        // 1000 nits is about 75.2% of the PQ range.
        assert!(
            (768..=770).contains(&code(pq_from_nits(1000.0))),
            "1000 nits is about 75.2% of PQ"
        );
    }

    #[test]
    fn pq_round_trips() {
        for nits in [0.1, 1.0, 100.0, 203.0, 1000.0, 4000.0, 10_000.0] {
            let back = nits_from_pq(pq_from_nits(nits));
            assert!((back - nits).abs() / nits < 1e-6, "{nits} -> {back}");
        }
    }

    #[test]
    fn ramp_uses_more_than_eight_bits() {
        let px = render(Pattern::Sdr10, 3440, 64, 0);
        let mut levels = std::collections::BTreeSet::new();
        for x in 0..3440 {
            levels.insert(px[x] & 0x3ff);
        }
        assert!(levels.len() > 900, "{} levels", levels.len());
    }

    #[test]
    fn frames_differ_and_pack_is_correct() {
        let a = render(Pattern::Pq, 256, 64, 0);
        let b = render(Pattern::Pq, 256, 64, 1);
        assert_ne!(a, b);
        assert_eq!(pack_r10g10b10a2(1023, 0, 0) & 0x3ff, 1023);
        assert_eq!((pack_r10g10b10a2(0, 1023, 0) >> 10) & 0x3ff, 1023);
        assert_eq!((pack_r10g10b10a2(0, 0, 1023) >> 20) & 0x3ff, 1023);
        assert_eq!(pack_r10g10b10a2(0, 0, 0) >> 30, 3);
    }
}
