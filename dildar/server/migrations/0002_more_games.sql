-- 0002: more live games.
-- SQLite cannot alter a CHECK constraint, so game_sessions is rebuilt with the
-- extended list of game types. Nothing else references this table.
CREATE TABLE game_sessions_new (
  id                TEXT PRIMARY KEY,
  couple_id         TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  game_type         TEXT NOT NULL CHECK (game_type IN (
                      'truth_dare','dice','would_you_rather','strip','roleplay','tease_timer','know_me',
                      'never_have_i','two_truths','who_more','tictactoe','connect4','draw_guess','date_night')),
  state_ciphertext  TEXT,
  state_nonce       TEXT,
  version           INTEGER NOT NULL DEFAULT 0,
  turn_user_id      TEXT REFERENCES users(id),
  status            TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','active','finished','cancelled')),
  created_by        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT INTO game_sessions_new
  (id, couple_id, game_type, state_ciphertext, state_nonce, version, turn_user_id, status, created_by, created_at, updated_at)
SELECT id, couple_id, game_type, state_ciphertext, state_nonce, version, turn_user_id, status, created_by, created_at, updated_at
FROM game_sessions;

DROP TABLE game_sessions;
ALTER TABLE game_sessions_new RENAME TO game_sessions;
CREATE INDEX game_sessions_couple ON game_sessions(couple_id, created_at DESC);
