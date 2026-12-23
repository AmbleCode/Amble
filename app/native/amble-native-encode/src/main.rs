//! amble-native-encode: prototype Windows helper for 10-bit (and, later, HDR) remote desktop.
//!
//! Uses only operating-system APIs (Media Foundation, Direct3D 11, DXGI) through the `windows`
//! crate (MIT or Apache-2.0). No Moonlight or Sunshine code or strings.
#[cfg(windows)]
mod encode;
mod pattern;
#[cfg(windows)]
mod probe;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    #[cfg(windows)]
    {
        let result = match args.first().map(String::as_str) {
            Some("probe") => probe::run(),
            Some("encode") => encode::run(&args[1..]),
            _ => {
                eprintln!(
                    "usage: amble-native-encode probe\n       amble-native-encode encode --codec hevc|av1 --source sdr10|pq|desktop \
                     [--width N --height N --frames N --fps N --bitrate-kbps N --out FILE --report FILE]"
                );
                std::process::exit(2);
            }
        };
        if let Err(e) = result {
            eprintln!("error: {e}");
            std::process::exit(1);
        }
    }
    #[cfg(not(windows))]
    {
        let _ = args;
        eprintln!("amble-native-encode only runs on Windows");
        std::process::exit(2);
    }
}
