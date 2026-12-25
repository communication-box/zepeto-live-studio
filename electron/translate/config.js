// 실시간 번역 설정: 지원 언어, 기본값, 값 검사
// 언어를 추가하려면 LANGS에 한 줄을 추가하면 된다 (번역 요청·자막 주소·설정 화면이 이 목록을 따른다).
const LANGS = [
  { code: 'ja', name: '일본어', native: '日本語', prompt: 'Japanese, as spoken by Japanese live streamers' },
  { code: 'zh-CN', name: '중국어 간체', native: '简体中文', prompt: 'Simplified Chinese with Mainland China vocabulary (视频, 软件, 网络, 质量, 信息) and Mainland live-stream phrasing' },
  { code: 'en', name: '영어', native: 'English', prompt: 'natural conversational English, as spoken by live streamers' },
  { code: 'zh-TW', name: '대만 번체', native: '繁體中文', prompt: 'Traditional Chinese written natively for Taiwan with Taiwanese vocabulary (影片, 軟體, 網路, 品質, 資訊, 直播) and Taiwanese phrasing. Translate directly from the source; never convert the zh-CN text' },
  { code: 'id', name: '인도네시아어', native: 'Bahasa Indonesia', prompt: 'casual everyday Indonesian' },
  { code: 'es', name: '스페인어', native: 'Español', prompt: 'natural conversational Spanish understood in both Latin America and Spain' },
  { code: 'th', name: '태국어', native: 'ภาษาไทย', prompt: 'natural conversational Thai' },
];
const SOUND_LANGS = ['ja', 'en']; // 한글 발음을 붙이는 언어
const LANG_CODES = LANGS.map((l) => l.code);

// 말하는 언어. stt: 음성 인식에 넘기는 코드, target: 같은 언어로는 번역하지 않기 위한 짝
const INPUT_LANGS = [
  { code: 'ko', name: '한국어', stt: 'ko-KR', target: null },
  { code: 'en', name: '영어', stt: 'en-US', target: 'en' },
  { code: 'ja', name: '일본어', stt: 'ja-JP', target: 'ja' },
  { code: 'zh-CN', name: '중국어', stt: 'cmn-Hans-CN', target: 'zh-CN' },
  { code: 'id', name: '인도네시아어', stt: 'id-ID', target: 'id' },
  { code: 'es', name: '스페인어', stt: 'es-419', target: 'es' },
  { code: 'th', name: '태국어', stt: 'th-TH', target: 'th' },
];

const STYLE = {
  font: '', // 비우면 언어마다 Windows 기본 글꼴
  fontSize: 44, weight: 700, color: '#FFFFFF',
  outlineColor: '#263B70', outlineWidth: 4, shadow: true,
  position: 'bottom', align: 'center',
  bgColor: '#000000', bgOpacity: 0,
  lines: 1, // 동시에 보이는 자막 수
  showOriginal: false, interim: false,
  autoClear: true, durationSec: 7, fade: true,
};

const DEFAULTS = {
  enabled: false,
  engine: 'gemini',
  plan: 'free', // free: 무료 한도에 맞춰 언어를 묶어 한 번에 요청, paid: 언어별로 동시에 요청
  modelMode: 'quality', // quality: 빠르고 자연스러운 모델부터, volume: 하루 한도가 큰 Gemma 4만
  comments: { on: false, suggest: true, sound: true }, // 외국어 댓글 해석, 추천 답변, 한글 발음(일본어·영어)
  mic: { id: '', label: '' },
  sensitivity: 60, // 0~100. 높을수록 작은 소리도 말로 본다
  inputLang: 'ko',
  autoDetect: false,
  speaker: 'none', // none | female | male (태국어처럼 말하는 사람에 따라 달라지는 표현)
  targets: Object.fromEntries(LANGS.map((l) => [l.code, { on: ['ja', 'en'].includes(l.code), show: true }])),
  glossary: [], // [{ source, ja, en, ... }]
  styles: { common: STYLE, all: {}, ...Object.fromEntries(LANG_CODES.map((c) => [c, {}])) },
  fileOutput: false,
};

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
function merge(base, over) {
  if (!isObj(base) || !isObj(over)) return over === undefined ? base : over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) if (!['__proto__', 'constructor', 'prototype'].includes(k)) out[k] = merge(base[k], v);
  return out;
}

const num = (v, lo, hi, d) => (v !== '' && v !== null && Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d);
const pick = (v, list, d) => (list.includes(v) ? v : d);
const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d);
const STYLE_CHECK = {
  font: (v) => String(v || '').replace(/[;{}<>]/g, '').slice(0, 200),
  fontSize: (v) => num(v, 12, 200, STYLE.fontSize), weight: (v) => num(v, 100, 900, STYLE.weight), color: (v) => hex(v, STYLE.color),
  outlineColor: (v) => hex(v, STYLE.outlineColor), outlineWidth: (v) => num(v, 0, 20, STYLE.outlineWidth), shadow: Boolean,
  position: (v) => pick(v, ['top', 'middle', 'bottom'], STYLE.position), align: (v) => pick(v, ['left', 'center', 'right'], STYLE.align),
  bgColor: (v) => hex(v, STYLE.bgColor), bgOpacity: (v) => num(v, 0, 1, 0), lines: (v) => num(v, 1, 5, 1),
  showOriginal: Boolean, interim: Boolean, autoClear: Boolean, durationSec: (v) => num(v, 1, 60, STYLE.durationSec), fade: Boolean,
};
function cleanStyle(s) {
  const out = {};
  for (const [k, fn] of Object.entries(STYLE_CHECK)) if (s && s[k] !== undefined && s[k] !== null) out[k] = fn(s[k]);
  return out;
}

// 저장된 값이 손상되었거나 예전 버전이어도 항상 쓸 수 있는 설정으로 만든다
function normalize(saved) {
  const c = merge(DEFAULTS, isObj(saved) ? saved : {});
  const styles = isObj(c.styles) ? c.styles : {};
  return {
    enabled: Boolean(c.enabled), engine: 'gemini', plan: pick(c.plan, ['free', 'paid'], 'free'), modelMode: pick(c.modelMode, ['quality', 'volume'], 'quality'),
    comments: { on: Boolean(c.comments?.on), suggest: c.comments?.suggest !== false, sound: c.comments?.sound !== false },
    mic: { id: String(c.mic?.id || '').slice(0, 300), label: String(c.mic?.label || '').slice(0, 300) },
    sensitivity: num(c.sensitivity, 0, 100, 60),
    inputLang: pick(c.inputLang, INPUT_LANGS.map((l) => l.code), 'ko'), autoDetect: Boolean(c.autoDetect),
    speaker: pick(c.speaker, ['none', 'female', 'male'], 'none'),
    targets: Object.fromEntries(LANG_CODES.map((l) => [l, { on: Boolean(c.targets?.[l]?.on), show: c.targets?.[l]?.show !== false }])),
    glossary: (Array.isArray(c.glossary) ? c.glossary : []).filter(isObj).slice(0, 300).map((g) => {
      const row = { source: String(g.source || '').slice(0, 60) };
      for (const l of LANG_CODES) if (g[l]) row[l] = String(g[l]).slice(0, 60);
      return row;
    }),
    styles: { common: { ...STYLE, ...cleanStyle(styles.common) }, all: cleanStyle(styles.all), ...Object.fromEntries(LANG_CODES.map((l) => [l, cleanStyle(styles[l])])) },
    fileOutput: Boolean(c.fileOutput),
  };
}

const styleFor = (cfg, page) => ({ ...cfg.styles.common, ...(cfg.styles[page] || {}) });

module.exports = { LANGS, SOUND_LANGS, LANG_CODES, INPUT_LANGS, STYLE, DEFAULTS, merge, normalize, styleFor };
