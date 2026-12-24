// API 키 보관: Windows 계정으로 암호화(safeStorage)한 별도 파일. DB·백업·테마 파일에는 들어가지 않는다.
const fs = require('fs');
const path = require('path');

class SecretStore {
  constructor(dir, safeStorage) {
    this.file = path.join(dir, 'translate-key.dat');
    this.safe = safeStorage;
    this.memory = '';
    this.persisted = false;
    try {
      if (fs.existsSync(this.file) && this.safe.isEncryptionAvailable()) { this.memory = this.safe.decryptString(fs.readFileSync(this.file)); this.persisted = true; }
    } catch { /* 다른 PC에서 복사한 파일 등: 다시 입력해야 한다 */ }
  }
  get() { return this.memory; }
  set(key) {
    this.memory = key;
    this.persisted = false;
    if (!this.safe.isEncryptionAvailable()) return; // 암호화할 수 없으면 저장하지 않고 이번 실행에서만 쓴다
    fs.writeFileSync(this.file, this.safe.encryptString(key), { mode: 0o600 });
    this.persisted = true;
  }
  clear() { this.memory = ''; this.persisted = false; try { fs.unlinkSync(this.file); } catch { /* 없음 */ } }
}

module.exports = { SecretStore };
