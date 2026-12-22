/**
 * Shared Session Helpers for Multi-Board-Game Hub
 * Backward compatible with legacy 'son_session'
 */
window.HubSession = (() => {
  const SESSION_KEY = 'bg_session';
  const LEGACY_KEY = 'son_session';
  const AUTH_KEY = 'son_auth_token';

  function save(data) {
    try {
      const payload = {
        gameId: data.gameId || 'sheriff',
        code: String(data.code || '').toUpperCase(),
        token: data.token || '',
        name: data.name || '',
      };
      localStorage.setItem(SESSION_KEY, JSON.stringify(payload));
    } catch (_) {}
  }

  function load() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw) return JSON.parse(raw);
      const legacy = localStorage.getItem(LEGACY_KEY);
      if (legacy) {
        const parsed = JSON.parse(legacy);
        if (parsed && parsed.code) {
          return { ...parsed, gameId: parsed.gameId || 'sheriff' };
        }
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  function clear() {
    try {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(LEGACY_KEY);
    } catch (_) {}
  }

  function getAuthToken() {
    try {
      return localStorage.getItem(AUTH_KEY) || '';
    } catch (_) {
      return '';
    }
  }

  function setAuthToken(token) {
    try {
      if (token) localStorage.setItem(AUTH_KEY, token);
      else localStorage.removeItem(AUTH_KEY);
    } catch (_) {}
  }

  return { save, load, clear, getAuthToken, setAuthToken };
})();
