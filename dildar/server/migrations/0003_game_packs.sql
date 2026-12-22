-- 0003: board / couple / duel / arcade game packs.
-- SQLite cannot alter a CHECK constraint, so game_sessions is rebuilt again with the
-- full list of game types. Nothing else references this table.
CREATE TABLE game_sessions_new (
  id                TEXT PRIMARY KEY,
  couple_id         TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  game_type         TEXT NOT NULL CHECK (game_type IN (
                      'truth_dare','dice','would_you_rather','strip','roleplay','tease_timer','know_me',
                      'never_have_i','two_truths','who_more','tictactoe','connect4','draw_guess','date_night',
                      'battleship','dots_boxes','gomoku','memory_match','snakes_ladders',
                      'compat_quiz','finish_sentence','story_builder','photo_hunt',
                      'rps','math_race','typing_race','reaction_race','game_2048','sudoku',
                      'air_hockey','flick_soccer')),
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
