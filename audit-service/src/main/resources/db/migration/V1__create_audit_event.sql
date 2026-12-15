CREATE TABLE audit_event (
    event_id       UUID PRIMARY KEY,
    incident_id    UUID NOT NULL,
    event_type     TEXT NOT NULL,
    occurred_at    TIMESTAMPTZ NOT NULL,
    actor_id       UUID,
    actor_role     TEXT,
    payload        JSONB NOT NULL
);

CREATE INDEX audit_event_incident_time_idx
    ON audit_event (incident_id, occurred_at, event_id);