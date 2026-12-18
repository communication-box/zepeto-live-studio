// 수집 규칙 관리 (원격 업데이트 지원)
// 규칙은 데이터(JSON)만 포함하며 실행 코드를 포함하지 않는다.
const fs = require('fs');
const path = require('path');
const https = require('https');

const DEFAULT_RULES = require('../rules/default-rules.json');

const SELECTOR_FIELDS = {
  chat: ['container', 'item', 'nickname', 'message', 'profile', 'userIdAttr'],
  donation: ['container', 'item', 'nickname', 'itemName', 'amount', 'gems', 'profile'],
  join: ['container', 'item', 'nickname', 'textPattern'],
  boost: ['container', 'item', 'nickname', 'kind', 'count'],
};

function cmpVersion(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

function validateRules(r, appVersion) {
  if (!r || typeof r !== 'object') throw new Error('규칙 형식 오류');
  if (typeof r.version !== 'string') throw new Error('규칙 버전이 없습니다');
  if (r.minAppVersion && cmpVersion(appVersion, r.minAppVersion) < 0) throw new Error(`이 규칙은 프로그램 ${r.minAppVersion} 이상이 필요합니다`);
  if (r.livePageUrlPattern != null) {
    if (typeof r.livePageUrlPattern !== 'string' || r.livePageUrlPattern.length > 300) throw new Error('livePageUrlPattern 오류');
    new RegExp(r.livePageUrlPattern); // 정규식 검증
  }
  for (const [feature, fields] of Object.entries(SELECTOR_FIELDS)) {
    const f = r[feature];
    if (f == null) continue;
    if (typeof f !== 'object') throw new Error(`${feature} 규칙 형식 오류`);
    for (const [k, v] of Object.entries(f)) {
      if (!fields.includes(k)) throw new Error(`${feature}.${k}는 허용되지 않는 항목입니다`);
      if (v != null && (typeof v !== 'string' || v.length > 300)) throw new Error(`${feature}.${k} 값 오류`);
    }
    if (f.textPattern) new RegExp(f.textPattern);
  }
  return r;
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    if (!/^https:\/\//.test(url)) return reject(new Error('수집 규칙 주소는 https만 허용됩니다'));
    const req = https.get(url, { timeout: 10000 }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`HTTP ${res.statusCode}`)); }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; if (body.length > 200000) req.destroy(new Error('규칙 파일이 너무 큽니다')); });
      res.on('end', () => { try { resolve(JSON.parse(body)); } catch { reject(new Error('JSON 형식 오류')); } });
    });
    req.on('timeout', () => req.destroy(new Error('시간 초과')));
    req.on('error', reject);
  });
}

class RulesManager {
  constructor(dir, appVersion) {
    this.file = path.join(dir, 'collector-rules.json');
    this.appVersion = appVersion;
    this.remote = null;
    this.source = 'default';
    this.lastError = '';
    try {
      this.remote = validateRules(JSON.parse(fs.readFileSync(this.file, 'utf8')), appVersion);
      this.source = 'cached';
    } catch { /* 저장된 규칙 없음 */ }
  }

  // 사용자가 직접 지정한 선택자 > 원격 규칙 > 기본 규칙
  effective(userOverrides = {}) {
    const base = this.remote || DEFAULT_RULES;
    const out = JSON.parse(JSON.stringify(base));
    for (const feature of Object.keys(SELECTOR_FIELDS)) {
      const o = userOverrides[feature];
      if (o && Object.values(o).some(Boolean)) out[feature] = { ...(out[feature] || {}), ...Object.fromEntries(Object.entries(o).filter(([, v]) => v)) };
    }
    if (userOverrides.livePageUrlPattern) out.livePageUrlPattern = userOverrides.livePageUrlPattern;
    return out;
  }

  async refresh(url) {
    if (!url) { this.lastError = ''; return { ok: false, reason: '원격 규칙 주소가 설정되지 않았습니다' }; }
    try {
      const r = validateRules(await fetchJson(url), this.appVersion);
      if (this.remote && cmpVersion(r.version, this.remote.version) <= 0 && this.source !== 'default') {
        return { ok: true, updated: false, version: this.remote.version };
      }
      this.remote = r;
      this.source = 'remote';
      fs.writeFileSync(this.file, JSON.stringify(r, null, 2));
      this.lastError = '';
      return { ok: true, updated: true, version: r.version };
    } catch (e) {
      // 실패하면 마지막으로 정상 작동한 규칙을 계속 사용
      this.lastError = e.message;
      return { ok: false, reason: e.message };
    }
  }
}

module.exports = { RulesManager, validateRules, cmpVersion, SELECTOR_FIELDS };
