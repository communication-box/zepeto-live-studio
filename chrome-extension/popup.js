chrome.runtime.sendMessage({ type: 'popup?' }, (s) => {
  if (!s) return;
  const conn = document.getElementById('conn');
  conn.textContent = s.connected ? '연결됨' : '프로그램이 꺼져 있음';
  conn.className = s.connected ? 'ok' : 'no';
  const att = document.getElementById('att');
  att.textContent = s.attached ? '연결 요청됨' : '대기';
  const port = document.getElementById('port');
  port.value = s.port;
  port.addEventListener('change', () => {
    const v = Number(port.value);
    if (v >= 1024 && v <= 65535) chrome.storage.local.set({ port: v });
  });
});
