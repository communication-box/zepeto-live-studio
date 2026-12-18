// SQLite 저장소 (sql.js: WebAssembly SQLite)
// 네이티브 모듈 없이 동작하므로 Windows 설치 파일 빌드와 자동 업데이트가 단순해진다.
// 데이터는 userData 폴더의 zls.db 파일에 저장되어 업데이트 후에도 유지된다.
const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

// 버전별 마이그레이션. 새 버전에서 DB 구조가 바뀌면 배열 끝에 추가한다.
const MIGRATIONS = [
  {
    version: 1,
    sql: `
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE viewers (
        key TEXT PRIMARY KEY,           -- 고유 식별 정보가 있으면 'id:<값>', 없으면 'nick:<닉네임>'
        nickname TEXT NOT NULL,
        user_id TEXT,
        profile TEXT,
        is_vip INTEGER NOT NULL DEFAULT 0,
        is_manager INTEGER NOT NULL DEFAULT 0,
        vip_since INTEGER,
        manager_since INTEGER,
        memo TEXT DEFAULT '',
        custom TEXT DEFAULT '{}',       -- 닉네임별 커스터마이징
        chat_count INTEGER NOT NULL DEFAULT 0,
        donation_count INTEGER NOT NULL DEFAULT 0,
        donation_amount INTEGER NOT NULL DEFAULT 0,
        visit_count INTEGER NOT NULL DEFAULT 0,
        first_seen INTEGER,
        last_seen INTEGER
      );
      CREATE TABLE role_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        viewer_key TEXT NOT NULL, role TEXT NOT NULL, action TEXT NOT NULL, ts INTEGER NOT NULL
      );
      CREATE TABLE sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        started_at INTEGER NOT NULL, ended_at INTEGER, page_url TEXT, title TEXT
      );
      CREATE TABLE events (
        id TEXT PRIMARY KEY, session_id INTEGER, type TEXT NOT NULL,
        viewer_key TEXT, payload TEXT NOT NULL, ts INTEGER NOT NULL
      );
      CREATE INDEX idx_events_session ON events(session_id);
      CREATE INDEX idx_events_viewer ON events(viewer_key);
    `,
  },
  {
    // 0.2.0: 제페토 웹에서 확인되는 공식 매니저 표시와 팬 레벨 저장
    version: 2,
    sql: `
      ALTER TABLE viewers ADD COLUMN zepeto_manager INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE viewers ADD COLUMN fan_level INTEGER;
      ALTER TABLE viewers ADD COLUMN follow_count INTEGER NOT NULL DEFAULT 0;
    `,
  },
];

class Database {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'zls.db');
    this.db = null;
    this.dirty = false;
    this.timer = null;
  }

  async open() {
    fs.mkdirSync(this.dir, { recursive: true });
    const SQL = await initSqlJs({
      locateFile: (f) => path.join(path.dirname(require.resolve('sql.js')), f),
    });
    const exists = fs.existsSync(this.file);
    this.db = exists ? new SQL.Database(fs.readFileSync(this.file)) : new SQL.Database();
    this.migrate(exists);
    // 변경 사항은 1초 간격으로 모아서 디스크에 기록한다.
    this.timer = setInterval(() => this.flush(), 1000);
    this.timer.unref?.();
  }

  currentVersion() {
    try {
      const r = this.get("SELECT value FROM settings WHERE key='__schema'");
      return r ? Number(JSON.parse(r.value)) : 0;
    } catch {
      return 0;
    }
  }

  migrate(existed) {
    const current = this.currentVersion();
    const pending = MIGRATIONS.filter((m) => m.version > current);
    if (!pending.length) return;
    // 마이그레이션 전에 자동 백업
    if (existed) {
      const backup = path.join(this.dir, 'backups');
      fs.mkdirSync(backup, { recursive: true });
      fs.copyFileSync(this.file, path.join(backup, `zls-v${current}-${Date.now()}.db`));
    }
    for (const m of pending) {
      try {
        this.db.exec('BEGIN');
        this.db.exec(m.sql);
        this.db.run("INSERT OR REPLACE INTO settings(key,value) VALUES('__schema',?)", [JSON.stringify(m.version)]);
        this.db.exec('COMMIT');
      } catch (e) {
        this.db.exec('ROLLBACK');
        throw new Error(`데이터베이스 마이그레이션 v${m.version} 실패: ${e.message}. 백업 폴더에 이전 데이터가 보관되어 있습니다.`);
      }
    }
    this.dirty = true;
    this.flush();
  }

  run(sql, params = []) {
    this.db.run(sql, params);
    this.dirty = true;
  }

  all(sql, params = []) {
    const stmt = this.db.prepare(sql);
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    stmt.free();
    return rows;
  }

  get(sql, params = []) {
    return this.all(sql, params)[0];
  }

  flush() {
    if (!this.dirty || !this.db) return;
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, Buffer.from(this.db.export()));
    fs.renameSync(tmp, this.file); // 기록 중 종료되어도 기존 파일이 손상되지 않도록
    this.dirty = false;
  }

  backupTo(target) {
    this.flush();
    fs.copyFileSync(this.file, target);
  }

  close() {
    clearInterval(this.timer);
    this.flush();
    this.db && this.db.close();
    this.db = null;
  }
}

module.exports = { Database, MIGRATIONS };
