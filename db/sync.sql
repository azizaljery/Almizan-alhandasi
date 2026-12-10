-- مزامنة المشاريع المشفّرة (worker/sync.mjs). إضافية بالكامل: لا تمس أي جدول قائم.
-- الخادم لا يملك مفتاح التشفير: blob نص مشفّر في جهاز العميل، وauth_hash تجزئة الإثبات لا الإثبات نفسه.
CREATE TABLE IF NOT EXISTS project_sync (
  id TEXT PRIMARY KEY,
  auth_hash TEXT NOT NULL,
  rev TEXT NOT NULL,
  blob TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sync_rate (
  k TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);
