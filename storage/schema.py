"""Base SQLite schema. Feature migrations are additive and idempotent."""

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    chat_id         INTEGER NOT NULL,
    user_id         INTEGER NOT NULL,
    username        TEXT,
    first_name      TEXT,
    total_counted   INTEGER NOT NULL DEFAULT 0,
    balance         INTEGER NOT NULL DEFAULT 0,
    earned_total    INTEGER NOT NULL DEFAULT 0,
    progress        INTEGER NOT NULL DEFAULT 0,
    last_counted_ts REAL    NOT NULL DEFAULT 0,
    last_msg_hash   TEXT,
    PRIMARY KEY (chat_id, user_id)
);

CREATE TABLE IF NOT EXISTS daily_stats (
    chat_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    day     TEXT    NOT NULL,
    count   INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (chat_id, user_id, day)
);

CREATE TABLE IF NOT EXISTS ledger (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id    INTEGER NOT NULL,
    user_id    INTEGER NOT NULL,
    amount     INTEGER NOT NULL,
    reason     TEXT    NOT NULL,
    admin_id   INTEGER,
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS duels (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id       INTEGER NOT NULL,
    challenger_id INTEGER NOT NULL,
    target_id     INTEGER NOT NULL,
    amount        INTEGER NOT NULL,
    status        TEXT    NOT NULL DEFAULT 'pending',
    winner_id     INTEGER,
    created_ts    REAL    NOT NULL,
    resolved_ts   REAL
);

CREATE TABLE IF NOT EXISTS quizzes (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id        INTEGER NOT NULL,
    question       TEXT    NOT NULL,
    answers        TEXT    NOT NULL,
    display_answer TEXT    NOT NULL DEFAULT '',
    prize          INTEGER NOT NULL DEFAULT 1,
    seq            INTEGER NOT NULL DEFAULT 1,
    total          INTEGER NOT NULL DEFAULT 1,
    status         TEXT    NOT NULL DEFAULT 'active',
    created_by     INTEGER,
    winner_id      INTEGER,
    created_ts     REAL    NOT NULL,
    resolved_ts    REAL
);

CREATE TABLE IF NOT EXISTS bot_meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id     INTEGER NOT NULL,
    user_id     INTEGER NOT NULL,
    item_code   TEXT    NOT NULL,
    item_title  TEXT    NOT NULL,
    price       INTEGER NOT NULL,
    status      TEXT    NOT NULL DEFAULT 'new',
    created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
    resolved_at TEXT,
    resolved_by INTEGER
);

-- 🐣 Общий питомец пары (как «огонёк» в TikTok). user_a < user_b.
-- status: pending (приглашение) -> active; declined / expired / abandoned.
-- a_day / b_day — последний день, когда A написал B и B написал A.
CREATE TABLE IF NOT EXISTS pets (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id         INTEGER NOT NULL,
    user_a          INTEGER NOT NULL,
    user_b          INTEGER NOT NULL,
    invited_by      INTEGER NOT NULL,
    status          TEXT    NOT NULL DEFAULT 'pending',
    species         TEXT    NOT NULL,
    name            TEXT,
    streak          INTEGER NOT NULL DEFAULT 0,
    best_streak     INTEGER NOT NULL DEFAULT 0,
    last_fed_day    TEXT,
    a_day           TEXT,
    b_day           TEXT,
    lost_streak     INTEGER NOT NULL DEFAULT 0,
    lost_ts         REAL    NOT NULL DEFAULT 0,
    last_remind_day TEXT,
    created_ts      REAL    NOT NULL,
    resolved_ts     REAL
);

-- 🐾 Питомцы 2.0: картинки (кэш file_id Telegram), кулдауны ухода, события.
CREATE TABLE IF NOT EXISTS pet_media (
    key     TEXT PRIMARY KEY,
    file_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pet_actions (
    pet_id  INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    action  TEXT    NOT NULL,
    ts      REAL    NOT NULL,
    PRIMARY KEY (pet_id, user_id, action)
);

-- status: open -> done / expired. pressed — кто уже нажал (через запятую).
CREATE TABLE IF NOT EXISTS pet_events (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    pet_id      INTEGER NOT NULL,
    chat_id     INTEGER NOT NULL,
    kind        TEXT    NOT NULL,
    status      TEXT    NOT NULL DEFAULT 'open',
    pressed     TEXT    NOT NULL DEFAULT '',
    message_id  INTEGER,
    created_ts  REAL    NOT NULL,
    expires_ts  REAL    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_daily_chat_day ON daily_stats (chat_id, day);
CREATE INDEX IF NOT EXISTS idx_users_top ON users (chat_id, total_counted DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_user ON ledger (chat_id, user_id);
CREATE INDEX IF NOT EXISTS idx_duels_pending ON duels (chat_id, status);
CREATE INDEX IF NOT EXISTS idx_quizzes_active ON quizzes (chat_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_chat ON orders (chat_id, status, id);
CREATE INDEX IF NOT EXISTS idx_pets_chat ON pets (chat_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS uq_pets_pair ON pets (chat_id, user_a, user_b)
    WHERE status IN ('pending', 'active');
CREATE INDEX IF NOT EXISTS idx_pet_events_open ON pet_events (status, expires_ts);
CREATE INDEX IF NOT EXISTS idx_pet_events_chat_time ON pet_events (chat_id, created_ts);
"""
