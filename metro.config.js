const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.resolver.assetExts.push('mp3', 'wav', 'png', 'jpg');

module.exports = config;
