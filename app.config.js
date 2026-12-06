/**
 * Extends app.json. When the web app is hosted under a sub-path (GitHub Pages
 * serves it at https://<user>.github.io/<repo>/), the build sets EXPO_BASE_URL
 * so links and files resolve correctly. Locally it is empty.
 */
module.exports = ({ config }) => {
  const baseUrl = (process.env.EXPO_BASE_URL || '').replace(/\/+$/, '');
  return {
    ...config,
    web: {
      ...config.web,
      name: 'Odd Job',
      shortName: 'Odd Job',
      lang: 'en-GB',
      themeColor: '#EAE4F6',
      backgroundColor: '#EAE4F6',
      description: 'A little help. A little extra. Private beta — all payments are simulated.',
    },
    experiments: { ...(config.experiments || {}), ...(baseUrl ? { baseUrl } : {}) },
  };
};
