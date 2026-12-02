# Native preview source fixtures

These are small, source-only Kotlin/Android and Swift/iOS projects for repeatable
native-preview development checks. They are test inputs, not bundled runtime assets and
are not copied by `scripts/copy-native-assets.mjs`.

The dated paired acceptance record remains
[`docs/implementation/native-preview-20260920.md`](../../../../../../docs/implementation/native-preview-20260920.md).
The fixtures preserve the source shape used by that evidence, but adding or editing a
fixture does not update the evidence and is not itself an end-to-end acceptance claim.

Generated outputs, Gradle wrapper JARs, derived data, APKs, simulator images, AVDs,
credentials, and tool caches must stay outside this directory. Use an already installed
Gradle 8.14.3 distribution and the host's existing Android/Xcode tools when running a
fixture. Do not download SDK components or accept vendor licenses from fixture setup.
