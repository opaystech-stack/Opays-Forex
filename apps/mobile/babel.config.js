module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // react-native-worklets/plugin alimente react-native-reanimated v4 (dont dépend
    // @gorhom/bottom-sheet). Il DOIT rester le dernier plugin de la liste. Sans lui, les
    // animations/worklets crashent au runtime sur appareil (non détecté par jest-expo qui
    // mocke Reanimated).
    plugins: ['react-native-worklets/plugin'],
  };
};
