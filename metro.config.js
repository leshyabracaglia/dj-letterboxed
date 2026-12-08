const path = require("path");
const { getPostHogExpoConfig } = require("posthog-react-native/metro");
const { withNativeWind } = require("nativewind/metro");

// Same as Expo's default config, plus the debug ID PostHog uses to match
// production stack traces to the source maps it uploads.
const config = getPostHogExpoConfig(__dirname);
// site/ is the Next.js marketing site, with its own node_modules (and its own
// React): keep Metro from crawling it.
const siteDir = path.join(__dirname, "site").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
config.resolver.blockList = [config.resolver.blockList, new RegExp(`^${siteDir}[\\/].*`)].flat().filter(Boolean);

module.exports = withNativeWind(config, { input: "./global.css" });
