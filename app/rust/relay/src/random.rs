/// Fills `out` from the operating system's secure random source.
pub(crate) fn fill(out: &mut [u8]) {
    #[cfg(test)]
    if deterministic::fill(out) {
        return;
    }
    getrandom::fill(out).expect("No secure PRNG available");
}

/// Lets unit tests replay the random stream used to generate the TypeScript vectors.
#[cfg(test)]
pub(crate) mod deterministic {
    use std::cell::Cell;

    thread_local!(static NEXT: Cell<Option<u32>> = const { Cell::new(None) });

    pub(crate) fn start() {
        NEXT.set(Some(0));
    }

    pub(super) fn fill(out: &mut [u8]) -> bool {
        let Some(mut next) = NEXT.get() else {
            return false;
        };
        for byte in out {
            *byte = (next.wrapping_mul(151).wrapping_add(next >> 8) & 0xff) as u8;
            next += 1;
        }
        NEXT.set(Some(next));
        true
    }
}
