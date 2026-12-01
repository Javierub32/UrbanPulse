CREATE TABLE "IncidentResolution" (
    "id" UUID PRIMARY KEY,
    "incidentId" UUID NOT NULL REFERENCES "Incident" ("id"),
    "assignmentId" UUID NOT NULL REFERENCES "Assignment" ("id"),
    "authorId" UUID NOT NULL REFERENCES "User" ("id"),
    "description" TEXT NOT NULL CHECK (length(trim("description")) > 0),
    "createdAt" TIMESTAMP NOT NULL
);

CREATE INDEX "idx_IncidentResolution_incident_created" ON "IncidentResolution" ("incidentId", "createdAt", "id");
