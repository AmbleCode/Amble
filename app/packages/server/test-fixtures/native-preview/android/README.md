# Kotlin Android fixture

This is an ordinary single-module Kotlin Android project. The selected debug variant is
`debug`, the application ID is `com.amble.fixture`, and the launcher is
`com.amble.fixture.MainActivity`. The project intentionally has no wrapper JAR;
generate a local Gradle 8.14.3 wrapper outside source review, or invoke an existing
verified Gradle 8.14.3 installation. The 2026-09-20 Windows acceptance used Gradle
8.14.3, Android build tools already installed on the host, and Temurin JDK 17.0.20.1.
The application uses Kotlin Gradle plugin 2.1.20 and Android Gradle plugin 8.11.0;
Gradle's own embedded Kotlin version is separate from the application's compiler.
Those versions describe evidence, not bundled
dependencies or a license grant.

Build with the project wrapper after local setup:

```text
gradlew :app:assembleDebug
```

The fixture has no checked-in build output, SDK, AVD, emulator image, or credentials.
