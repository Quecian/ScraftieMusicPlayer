// Babel config (SDK 58). Reanimated 4 runs on react-native-worklets;
// its Babel plugin must be listed LAST so worklet functions in
// components (drawer, waveform, mini-player gestures) are transformed.
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: ['react-native-worklets/plugin'],
  };
};
