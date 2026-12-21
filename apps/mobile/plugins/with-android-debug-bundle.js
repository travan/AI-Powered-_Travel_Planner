/* global require, module */
const { withAppBuildGradle } = require("expo/config-plugins");

module.exports = function withAndroidDebugBundle(config) {
  return withAppBuildGradle(config, (config) => {
    const anchor = '    bundleCommand = "export:embed"';
    const setting = "    debuggableVariants = []";
    if (config.modResults.contents.includes(setting)) return config;
    if (!config.modResults.contents.includes(anchor)) {
      throw new Error("Could not locate the React Native Android bundle configuration");
    }
    config.modResults.contents = config.modResults.contents.replace(
      anchor,
      `${anchor}\n${setting} // Embed JS for native debug installs without Expo Dev Client`,
    );
    return config;
  });
};
