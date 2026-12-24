// 제페토 라이브 선물 목록(이름·사진·젬 값) 미리 받기.
// 제페토 라이브 웹페이지가 스스로 받아 오는 공개 목록과 같은 주소이며, 로그인 정보는 보내지 않는다 (2026-12-24 확인)
const { fetchJson } = require('./rules');

const CATALOG_URL = 'https://content-fgw.zepeto.io/capi/v2/contents/live?platform=ios&version=5.0.0&language=ko';
const DEFAULT_GIFTS = require('../rules/default-gifts.json').items;

function parseCatalog(json) {
  const list = Array.isArray(json?.contents) ? json.contents : [];
  // 젬이 아닌 재화(코인)로 파는 선물의 값은 젬 값으로 쓰지 않는다
  return list.filter((i) => i && i.title).map((i) => ({ name: String(i.title), image: String(i.thumbnail || ''), price: i.isZem ? i.price : undefined }));
}

async function fetchCatalog(fetcher = fetchJson) {
  const items = parseCatalog(await fetcher(CATALOG_URL));
  if (!items.length) throw new Error('선물 목록이 비어 있습니다');
  return items;
}

module.exports = { fetchCatalog, parseCatalog, DEFAULT_GIFTS };
