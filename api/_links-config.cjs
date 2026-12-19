'use strict';

// Only Firebase's public web configuration is returned to the browser.
module.exports = function linksConfig() {
  try {
    const value = JSON.parse(process.env.FIREBASE_LINKS_CONFIG || '{}');
    if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(value.projectId || '') ||
        typeof value.apiKey !== 'string' || !/^[A-Za-z0-9_-]{20,200}$/.test(value.apiKey) ||
        typeof value.authDomain !== 'string' ||
        !/^[a-z0-9.-]+$/.test(value.authDomain) ||
        !value.authDomain.endsWith('.firebaseapp.com')) return null;
    const config = { apiKey: value.apiKey, authDomain: value.authDomain, projectId: value.projectId };
    if (typeof value.appId === 'string') config.appId = value.appId;
    return config;
  } catch { return null; }
};
