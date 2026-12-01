CREATE TABLE "IncidentInformationRequest" (
    "id" UUID PRIMARY KEY,
    "incidentId" UUID NOT NULL REFERENCES "Incident" ("id"),
    "requestedById" UUID NOT NULL REFERENCES "User" ("id"),
    "reason" TEXT NOT NULL,
    "requestedAt" TIMESTAMP NOT NULL,
    "response" TEXT,
    "respondedAt" TIMESTAMP
);

CREATE UNIQUE INDEX "uq_IncidentInformationRequest_pending"
    ON "IncidentInformationRequest" ("incidentId") WHERE "respondedAt" IS NULL;

INSERT INTO "IncidentInformationRequest" ("id", "incidentId", "requestedById", "reason", "requestedAt")
SELECT gen_random_uuid(), latest."incidentId", latest."userId", COALESCE(latest."reason", ''), latest."changedAt"
FROM (
    SELECT DISTINCT ON (sc."incidentId") sc."incidentId", sc."userId", sc."reason", sc."changedAt"
    FROM "StatusChange" sc JOIN "Incident" i ON i."id" = sc."incidentId"
    WHERE sc."comment" = 'INFORMATION_REQUESTED' AND i."status" = 'REPORTED'
      AND sc."changedAt" IS NOT NULL AND sc."userId" IS NOT NULL
    ORDER BY sc."incidentId", sc."changedAt" DESC, sc."id" DESC
) latest;
