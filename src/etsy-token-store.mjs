// The Etsy refresh token in use. Etsy accepts a refresh token for 90 days and
// gives a new one with every refresh, so the newest one is kept: in memory at
// once, and saved in this service's Render setting ETSY_REFRESH_TOKEN (Render
// API, RENDER_API_KEY in Render), so a restart or the next deploy starts from
// it and the connection never runs out. The token is never logged.
const SAVE_EVERY_MS = 12 * 60 * 60 * 1000;

export function createEtsyTokenStore({ env = process.env, fetchImpl = (...args) => fetch(...args), now = () => Date.now() } = {}) {
  let current = String(env.ETSY_REFRESH_TOKEN || '').trim();
  let savedValue = current, lastSavedAt = 0, lastError = null, saving = null;
  const serviceId = () => String(env.RENDER_SERVICE_ID || '').trim();
  const apiKey = () => String(env.RENDER_API_KEY || '').trim();
  const canSave = () => Boolean(apiKey() && serviceId());

  async function saveToRender(value) {
    const response = await fetchImpl(`https://api.render.com/v1/services/${encodeURIComponent(serviceId())}/env-vars/ETSY_REFRESH_TOKEN`, {
      method: 'PUT',
      headers: { authorization: 'Bearer ' + apiKey(), 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ value }),
      signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) {
      const detail = (await response.text().catch(() => '')).replaceAll(value, '[token]').slice(0, 200);
      throw new Error('Render did not save the Etsy token (HTTP ' + response.status + ')' + (detail ? ': ' + detail : '') + '.');
    }
  }

  // Saves the newest token in Render (at once when asked, else at most every
  // 12 hours); one save at a time.
  async function persist({ force = false } = {}) {
    if (!canSave() || !current || current === savedValue) return false;
    if (!force && now() - lastSavedAt < SAVE_EVERY_MS) return false;
    if (saving) return saving;
    const value = current;
    saving = saveToRender(value)
      .then(() => { savedValue = value; lastSavedAt = now(); lastError = null; return true; })
      .catch(error => { lastError = String(error?.message || error); console.warn('[Etsy token]', lastError); return false; })
      .finally(() => { saving = null; });
    return saving;
  }

  return {
    refreshToken: () => current,
    // A new token from Etsy (a refresh, or reconnecting): used from now on and saved.
    async update(token, { force = false } = {}) {
      const value = String(token || '').trim();
      if (!value || value === current) return false;
      current = value;
      env.ETSY_REFRESH_TOKEN = value;
      return persist({ force: force || !lastSavedAt });
    },
    status: () => ({ autoSave: canSave(), lastSavedAt: lastSavedAt ? new Date(lastSavedAt).toISOString() : null, lastError }),
    canSave
  };
}
