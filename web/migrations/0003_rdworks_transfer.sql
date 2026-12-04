CREATE TABLE transfer_tickets_new (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target TEXT NOT NULL CHECK(target IN ('corel','rdworks')),
  expires_at TEXT NOT NULL,
  redeemed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO transfer_tickets_new (token_hash,user_id,target,expires_at,redeemed_at,created_at)
SELECT token_hash,user_id,target,expires_at,redeemed_at,created_at FROM transfer_tickets;
DROP TABLE transfer_tickets;
ALTER TABLE transfer_tickets_new RENAME TO transfer_tickets;
