# Swift iOS fixture

This is a dependency-free SwiftUI project with one public shared `CounterApp` scheme
and a `Debug` configuration. It requires a user-owned Mac with full Xcode and an iOS
Simulator runtime. The 2026-09-20 acceptance record used Xcode 27 and an iOS 27
Simulator runtime as recorded in the dated fixture evidence. Xcode and Simulator are
Apple-provided and are never copied into this repository or installed by fixture setup.

Build through Amble's iOS adapter with a managed derived-data directory. Do not place
derived data, simulator devices, signing credentials, or generated app bundles in this
source directory. This project is suitable for simulator builds and does not require a
physical-device signing identity.
