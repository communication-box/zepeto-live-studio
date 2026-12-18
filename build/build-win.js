// Windows 설치 파일 빌드 스크립트
// - Windows에서는 그냥 electron-builder를 실행한다.
// - Linux/macOS에서는 Wine 없이 빌드할 수 있도록, electron-builder에 내장된
//   순수 JS 언인스톨러 추출기(UninstallerReader)를 사용하게 한다.
// 사용: node build/build-win.js [--publish]
const { build, Platform } = require('electron-builder');

if (process.platform !== 'win32') {
  const mv = require('app-builder-lib/out/util/macosVersion');
  mv.isMacOsCatalina = () => true;
}

build({
  targets: Platform.WINDOWS.createTarget(['nsis'], 1 /* x64 */),
  publish: process.argv.includes('--publish') ? 'always' : 'never',
})
  .then((files) => { console.log('\n완료:\n' + files.join('\n')); })
  .catch((e) => { console.error(e); process.exit(1); });
