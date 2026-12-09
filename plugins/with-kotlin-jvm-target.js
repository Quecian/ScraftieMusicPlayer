// Config plugin: two native fixes that `expo prebuild` keeps wiping, made
// permanent. Registered in app.json as "./plugins/with-kotlin-jvm-target.js"
// (name kept from v1 — it covers both fixes now).
//
// Fix 1 — Kotlin JVM target 17 for all subprojects (root android/build.gradle).
// react-native-image-colors only pins a JVM target when AGP < 8; on AGP 9 its
// Java tasks get 17 while its Kotlin tasks default to the host JDK (24/25),
// failing the build with "Inconsistent JVM Target Compatibility".
//
// Fix 2 — tailnet.aar app-level dependency (android/app/build.gradle).
// The embedded-Tailscale AAR (gomobile) must be declared by the APP module —
// a library AAR cannot contain a local AAR — or the APK ships without the
// Tailscale engine. Hand-added 2026-11-24; wiped by prebuild 2026-11-27.
const { withDangerousMod, withProjectBuildGradle } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const JVM_BLOCK = `
// Injected by plugins/with-kotlin-jvm-target.js — do not remove by hand;
// edit the plugin instead. Forces Kotlin JVM target 17 for all subprojects
// (react-native-image-colors does not pin one on AGP 9).
subprojects {
  tasks.withType(org.jetbrains.kotlin.gradle.tasks.KotlinCompile).configureEach {
    compilerOptions {
      jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
  }
}
`;

const TAILNET_LINES = `
    // tailnet.aar (gomobile) — packaged by the app, since a library AAR cannot contain a local AAR
    // Injected by plugins/with-kotlin-jvm-target.js — edit the plugin, not this file.
    implementation(files("../../modules/scraftie-tailnet/android/libs/tailnet.aar"))`;

function withJvmTarget(config) {
  return withDangerousMod(config, [
    'android',
    async (config) => {
      const file = path.join(config.modRequest.platformProjectRoot, 'build.gradle');
      const contents = fs.readFileSync(file, 'utf8');
      if (!contents.includes('JVM_17')) {
        fs.writeFileSync(file, contents.trimEnd() + '\n' + JVM_BLOCK);
      }
      return config;
    },
  ]);
}

function withTailnetDependency(config) {
  return withProjectBuildGradle(config, (config) => {
    const contents = config.modResults.contents;
    if (!contents.includes('tailnet.aar')) {
      const anchor = 'implementation("com.facebook.react:react-android")';
      if (contents.includes(anchor)) {
        config.modResults.contents = contents.replace(anchor, anchor + TAILNET_LINES);
      }
    }
    return config;
  });
}

module.exports = function withScraftieNativeFixes(config) {
  config = withJvmTarget(config);
  config = withTailnetDependency(config);
  return config;
};
