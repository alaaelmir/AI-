// Extends app.json. EXPO_BASE_URL is set only by the deploy workflow, because
// GitHub Pages serves the site under /AI-/. Local `expo start` stays at /.
module.exports = ({ config }) => {
  const baseUrl = process.env.EXPO_BASE_URL;
  if (!baseUrl) return config;
  return { ...config, experiments: { ...config.experiments, baseUrl } };
};
