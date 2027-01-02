// key_pool.js — Lazy-loading Multi-Key Auto-Rotation Manager (CommonJS)
// Reads process.env dynamically so load order before/after dotenv NEVER causes size === 0!
class KeyPool {
  constructor(name, envVarNames = [], { cooldownMs = 60 * 1000 } = {}) {
    this.name = name;
    this.envVarNames = envVarNames;
    this.cooldownMs = cooldownMs;
    this.state = new Map(); // key -> { coolUntil, failCount }
    this.cursor = 0;
  }

  _syncKeys() {
    const raw = [];
    for (const varName of this.envVarNames) {
      const val = process.env[varName];
      if (!val) continue;
      for (const part of String(val).split(',')) {
        const k = part.trim();
        if (k && !raw.includes(k)) raw.push(k);
      }
    }
    for (const k of raw) {
      if (!this.state.has(k)) this.state.set(k, { coolUntil: 0, failCount: 0 });
    }
    return raw.map((key) => ({ key, meta: this.state.get(key) }));
  }

  get size() {
    return this._syncKeys().length;
  }

  getAvailable() {
    const keys = this._syncKeys();
    const now = Date.now();
    const list = [];
    for (let i = 0; i < keys.length; i++) {
      const idx = (this.cursor + i) % keys.length;
      if (now >= keys[idx].meta.coolUntil) list.push({ idx, ...keys[idx] });
    }
    if (!list.length && keys.length) {
      let bestIdx = 0;
      for (let i = 1; i < keys.length; i++) {
        if (keys[i].meta.coolUntil < keys[bestIdx].meta.coolUntil) bestIdx = i;
      }
      list.push({ idx: bestIdx, ...keys[bestIdx] });
    }
    return list;
  }

  async run(fn) {
    const candidates = this.getAvailable();
    if (!candidates.length) {
      throw new Error(`Add ${this.envVarNames.join(' or ')} to config.env`);
    }

    let lastErr = null;
    for (const { idx, key, meta } of candidates) {
      try {
        const result = await fn(key);
        meta.failCount = 0;
        this.cursor = (idx + 1) % Math.max(1, this.size);
        return result;
      } catch (err) {
        lastErr = err;
        const status = err?.response?.status;
        const msg = String(err?.response?.data?.message || err?.message || '').toLowerCase();
        const isRateOrAuth =
          status === 429 ||
          status === 401 ||
          status === 403 ||
          msg.includes('quota') ||
          msg.includes('rate limit') ||
          msg.includes('resource_exhausted') ||
          msg.includes('api key');

        if (isRateOrAuth) {
          meta.failCount++;
          const waitMs = status === 401 || status === 403 ? 10 * 60 * 1000 : this.cooldownMs;
          meta.coolUntil = Date.now() + waitMs;
          console.warn(`[KeyPool:${this.name}] Key #${idx + 1} cooled down for ${Math.round(waitMs / 1000)}s (status=${status || 'quota'})`);
          continue;
        }
        throw err;
      }
    }

    throw lastErr || new Error(`[KeyPool:${this.name}] All keys failed or rate-limited`);
  }
}

const geminiPool = new KeyPool('Gemini', ['GEMINI_KEYS', 'GEMINI_API_KEY'], { cooldownMs: 60 * 1000 });
const rapidApiPool = new KeyPool('RapidAPI', ['RAPIDAPI_KEYS', 'RAPIDAPI_KEY'], { cooldownMs: 2 * 60 * 1000 });

module.exports = { KeyPool, geminiPool, rapidApiPool };