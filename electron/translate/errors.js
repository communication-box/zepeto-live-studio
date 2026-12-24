// 번역·음성 인식 서비스 오류. kind로 다음 행동(다시 시도, 멈춤, 다른 모델)을 정한다.
// auth: 키 문제(멈춤) | quota: 한도 | model: 모델 없음 | config: 설정 거부 | network/server: 잠시 뒤 다시 시도 | bad: 응답을 쓸 수 없음
class ServiceError extends Error {
  constructor(kind, message, extra = {}) { super(message); this.kind = kind; Object.assign(this, extra); }
}

function classify(status, text) {
  const t = String(text || '');
  if (/API[_ ]?key[_ ](not valid|invalid|expired|not found)|API_KEY|PERMISSION_DENIED|UNAUTHENTICATED|unregistered callers|leaked/i.test(t) || status === 401 || status === 403) {
    return new ServiceError('auth', 'Gemini API 키가 올바르지 않거나 사용 권한이 없습니다. 키를 다시 확인하세요.');
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(t)) {
    const daily = /PerDay|per day/i.test(t);
    const wait = Number((t.match(/"retryDelay"\s*:\s*"([\d.]+)s"/) || t.match(/retry in ([\d.]+)s/i) || [])[1]);
    return new ServiceError('quota', daily ? '오늘의 무료 사용 한도를 모두 썼습니다.' : '요청이 많아 잠시 기다립니다.', { daily, waitMs: Number.isFinite(wait) ? Math.ceil(wait * 1000) : 20000 });
  }
  if (status === 404 || /not found for API version|model.{0,80}(not found|not supported)/i.test(t)) return new ServiceError('model', '이 키로 쓸 수 있는 모델을 찾지 못했습니다.');
  if (/location is not supported|FAILED_PRECONDITION/i.test(t)) return new ServiceError('auth', '이 지역이나 계정에서는 Gemini API를 쓸 수 없습니다.');
  if (status === 400 || /INVALID_ARGUMENT|invalid argument|unknown name|invalid json/i.test(t)) return new ServiceError('config', 'Gemini가 요청 형식을 받아들이지 않았습니다.');
  return new ServiceError('server', `Gemini 서버 오류입니다${status ? ` (${status})` : ''}.`);
}

module.exports = { ServiceError, classify };
