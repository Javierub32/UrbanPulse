ALTER TABLE atmospheric_request
    ADD COLUMN last_attempt_at TIMESTAMPTZ,
    ADD COLUMN incomplete_responses INTEGER NOT NULL DEFAULT 0;
