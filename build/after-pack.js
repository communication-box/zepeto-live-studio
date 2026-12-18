// 빌드 후처리: Windows 실행 파일(.exe)에 아이콘과 버전 정보를 기록한다.
// (Linux/macOS에서 빌드할 때 Wine 없이 처리하기 위해 순수 JS 라이브러리 resedit 사용)
const fs = require('fs');
const path = require('path');

exports.default = async function afterPack(ctx) {
  if (ctx.electronPlatformName !== 'win32') return;
  const { NtExecutable, NtExecutableResource, Data, Resource } = await import('resedit');
  const info = ctx.packager.appInfo;
  const exe = path.join(ctx.appOutDir, `${ctx.packager.platformSpecificBuildOptions.executableName || info.productFilename}.exe`);
  const pe = NtExecutable.from(fs.readFileSync(exe), { ignoreCert: true });
  const res = NtExecutableResource.from(pe);

  const icoFile = Data.IconFile.from(fs.readFileSync(path.join(__dirname, 'icon.ico')));
  const groups = Resource.IconGroupEntry.fromEntries(res.entries);
  const groupId = groups.length ? groups[0].id : 1;
  const lang = groups.length ? groups[0].lang : 1033;
  Resource.IconGroupEntry.replaceIconsForResource(res.entries, groupId, lang, icoFile.icons.map((i) => i.data));

  const versions = Resource.VersionInfo.fromEntries(res.entries);
  const vi = versions[0] || Resource.VersionInfo.createEmpty();
  const [a, b, c] = info.version.split('.').map((n) => parseInt(n, 10) || 0);
  vi.setFileVersion(a, b, c, 0, lang);
  vi.setProductVersion(a, b, c, 0, lang);
  const strings = {
    ProductName: info.productName, FileDescription: info.productName, CompanyName: info.productName,
    LegalCopyright: info.copyright, OriginalFilename: path.basename(exe), InternalName: info.productName,
    FileVersion: info.version, ProductVersion: info.version,
  };
  for (const lng of vi.getAllLanguagesForStringValues()) vi.setStringValues(lng, strings);
  if (!vi.getAllLanguagesForStringValues().length) vi.setStringValues({ lang, codepage: 1200 }, strings);
  vi.outputToResourceEntries(res.entries);

  res.outputResource(pe);
  fs.writeFileSync(exe, Buffer.from(pe.generate()));
  console.log(`  • 실행 파일 아이콘/버전 정보 적용: ${path.basename(exe)} v${info.version}`);
};
