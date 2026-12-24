// "새 채팅이 없습니다" 안내: 방송이 조용할 때도 나오므로, 창을 다시 열거나 채팅이 들어오면 지운다.
const QUIET_FIRST = '방송에 연결했지만 1분 동안 새 채팅이나 이벤트가 없습니다. 방송이 진행 중인지 확인하세요. (아직 조용한 방송이면 그대로 두셔도 됩니다)';
const QUIET_CHAT = '5분 동안 새 채팅이 없습니다. 방송이 켜져 있다면 그대로 두셔도 됩니다. 채팅이 올라오는데도 이 안내가 보이면 제페토 창을 확인하세요.';
const isQuietNotice = (text) => text === QUIET_FIRST || text === QUIET_CHAT;

// 조용한 방송 안내만 지운다 (인터넷 오류 등 다른 문제의 안내는 남긴다). 지웠으면 true
function clearQuietNotice(status) {
  if (!isQuietNotice(status.lastError)) return false;
  status.lastError = '';
  return true;
}

module.exports = { QUIET_FIRST, QUIET_CHAT, isQuietNotice, clearQuietNotice };
