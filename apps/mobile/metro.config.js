// Metro configuré pour le monorepo npm workspaces OpaysBiz.
// Permet à Metro de surveiller la racine du monorepo et de résoudre les modules
// hoistés à la racine (`<root>/node_modules`) ainsi que ceux locaux à l'app.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// 1. Surveiller tous les fichiers du monorepo (packages partagés inclus).
config.watchFolders = [monorepoRoot];

// 2. Résoudre les modules depuis l'app puis depuis la racine du monorepo.
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// Lorsque Expo CLI bundle pour le web via Metro, il doit localiser les assets .wasm d'expo-sqlite
// installés à la racine du monorepo.
config.resolver.assetExts = [...(config.resolver.assetExts ?? []), 'wasm'];

module.exports = config;
