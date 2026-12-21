/* global require, module */
const { withPodfile, withXcodeProject } = require("expo/config-plugins");

// fmt 11's compile-time format checks fail with Apple Clang 21 in C++20.
// Compile the standalone fmt pod as C++17 until the upstream dependency is updated.
const patch = `
    installer.pods_project.targets.each do |target|
      if target.name == 'fmt'
        target.build_configurations.each do |config|
          config.build_settings['CLANG_CXX_LANGUAGE_STANDARD'] = 'c++17'
        end
      end
      if target.name == 'ReactCodegen'
        target.shell_script_build_phases.each do |phase|
          # React Native's generated command splits paths containing spaces.
          original = '/bin/sh -c "$WITH_ENVIRONMENT $SCRIPT_PHASES_SCRIPT"'
          replacement = '. "$WITH_ENVIRONMENT"; /bin/bash "$SCRIPT_PHASES_SCRIPT"'
          phase.shell_script = phase.shell_script.sub(original, replacement)
        end
      end
      if target.name == 'EXConstants'
        target.shell_script_build_phases.each do |phase|
          # Keep the script path intact when the checkout directory contains spaces.
          original = 'bash -l -c "$PODS_TARGET_SRCROOT/../scripts/get-app-config-ios.sh"'
          # The upstream script also calls basename on PROJECT_DIR without quotes.
          replacement = 'PROJECT_DIR=/Pods PROJECT_ROOT="$PODS_ROOT/../.." bash -l "$PODS_TARGET_SRCROOT/../scripts/get-app-config-ios.sh"'
          phase.shell_script = phase.shell_script.sub(original, replacement)
        end
      end
    end
`;

module.exports = function withIosBuildCompat(config) {
  config = withPodfile(config, (config) => {
    const anchor = "    # This is necessary for Xcode 14";
    if (!config.modResults.contents.includes("CLANG_CXX_LANGUAGE_STANDARD'] = 'c++17'")) {
      if (!config.modResults.contents.includes(anchor)) {
        throw new Error("Could not locate the CocoaPods post_install hook");
      }
      config.modResults.contents = config.modResults.contents.replace(anchor, patch + "\n" + anchor);
    }
    return config;
  });
  return withXcodeProject(config, (config) => {
    const phases = config.modResults.hash.project.objects.PBXShellScriptBuildPhase ?? {};
    for (const phase of Object.values(phases)) {
      if (typeof phase !== "object" || phase.name !== '"Bundle React Native code and images"') continue;
      const script = JSON.parse(phase.shellScript);
      const pattern = /`[^`\n]*react-native-xcode\.sh[^`\n]*`/;
      if (pattern.test(script)) {
        const replacement = `RN_XCODE_SCRIPT=$("$NODE_BINARY" --print "require('path').dirname(require.resolve('react-native/package.json')) + '/scripts/react-native-xcode.sh'")\n/bin/bash "$RN_XCODE_SCRIPT"`;
        phase.shellScript = JSON.stringify(script.replace(pattern, replacement));
      }
    }
    return config;
  });
};
