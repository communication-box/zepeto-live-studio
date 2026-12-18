// 자동 업데이트 (electron-updater)
// - 실행 시 + 4시간마다 확인, 백그라운드 다운로드
// - 방송 연결 중에는 강제로 재시작하지 않고, 종료할 때 설치
// - 업데이트 후 첫 실행 시 변경 내역 표시
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

function setupUpdater({ send, isBroadcasting, getSettings, userData, version, beforeInstall }) {
  const state = { status: 'idle', version, available: null, progress: 0, error: '', notes: '', justUpdated: null };
  const emit = () => send('update', { ...state });

  // 업데이트 직후 첫 실행인지 확인
  const marker = path.join(userData, 'last-version.json');
  try {
    const last = JSON.parse(fs.readFileSync(marker, 'utf8'));
    if (last.version !== version) state.justUpdated = { from: last.version, to: version, notes: last.pendingNotes || '' };
  } catch { /* 첫 설치 */ }
  const saveMarker = (pendingNotes = '') => fs.writeFileSync(marker, JSON.stringify({ version, pendingNotes }));
  saveMarker();

  if (!app.isPackaged) {
    state.status = 'dev';
    state.error = '개발 모드에서는 자동 업데이트를 확인하지 않습니다.';
    return { state, check: async () => { emit(); return state; }, installNow: () => {} };
  }

  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true; // 다음 종료 시 자동 설치
  autoUpdater.allowPrerelease = getSettings().channel === 'beta';

  autoUpdater.on('checking-for-update', () => { state.status = 'checking'; emit(); });
  autoUpdater.on('update-not-available', () => { state.status = 'latest'; emit(); });
  autoUpdater.on('update-available', (info) => {
    state.status = 'downloading';
    state.available = info.version;
    state.notes = typeof info.releaseNotes === 'string' ? info.releaseNotes : (info.releaseNotes || []).map((n) => n.note).join('\n');
    emit();
  });
  autoUpdater.on('download-progress', (p) => { state.progress = Math.round(p.percent); emit(); });
  autoUpdater.on('update-downloaded', () => {
    state.status = 'ready';
    saveMarker(state.notes);
    emit();
  });
  autoUpdater.on('error', (e) => {
    state.status = 'error';
    const msg = String(e && e.message || e);
    state.error = /404|Cannot find|No published versions|ENOTFOUND|latest\.yml/i.test(msg)
      ? '업데이트 서버에서 정보를 찾지 못했습니다. (업데이트 서버 설정 또는 인터넷 연결을 확인하세요)'
      : msg.slice(0, 300);
    emit();
  });

  const check = async (manual = false) => {
    if (!manual && !getSettings().auto) return state;
    autoUpdater.allowPrerelease = getSettings().channel === 'beta';
    try { await autoUpdater.checkForUpdates(); } catch { /* error 이벤트에서 처리 */ }
    return state;
  };

  setTimeout(() => check(), 5000);
  setInterval(() => check(), 4 * 3600 * 1000);

  return {
    state,
    check,
    installNow: () => {
      if (state.status !== 'ready') throw new Error('설치할 업데이트가 없습니다');
      if (isBroadcasting()) throw new Error('방송 연결 중에는 재시작하지 않습니다. 방송 연결을 해제하거나 프로그램을 종료하면 업데이트가 설치됩니다.');
      beforeInstall();
      autoUpdater.quitAndInstall(false, true);
    },
  };
}

module.exports = { setupUpdater };
