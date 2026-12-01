CREATE TABLE "IncidentComment" (
    "id" UUID PRIMARY KEY,
    "incidentId" UUID NOT NULL REFERENCES "Incident" ("id"),
    "authorId" UUID NOT NULL REFERENCES "User" ("id"),
    "body" VARCHAR(2000) NOT NULL,
    "createdAt" TIMESTAMP NOT NULL
);

CREATE INDEX "idx_IncidentComment_incident_created" ON "IncidentComment" ("incidentId", "createdAt", "id");
