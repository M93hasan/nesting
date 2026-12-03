-- Receipts survive export history deletion so a retry cannot charge again.
CREATE TABLE IF NOT EXISTS export_authorization_receipts (
      user_id INTEGER NOT NULL,
      idempotency_key TEXT NOT NULL,
      payload_hash TEXT NOT NULL,
      export_id INTEGER NOT NULL,
      PRIMARY KEY (user_id,idempotency_key),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
