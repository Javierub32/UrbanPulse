ALTER TABLE "IncidentInformationRequest"
    ADD COLUMN "cancelledAt" TIMESTAMP,
    ADD COLUMN "cancelledById" UUID REFERENCES "User" ("id"),
    ADD COLUMN "cancellationReason" TEXT;

-- Historical requests on incidents no longer in review cannot be answered.
UPDATE "IncidentInformationRequest" r
SET "cancelledAt" = COALESCE(i."updatedAt", r."requestedAt"),
    "cancellationReason" = 'Solicitud cerrada al finalizar la revisión.'
FROM "Incident" i
WHERE r."incidentId" = i."id" AND r."respondedAt" IS NULL AND i."status" <> 'REPORTED';

DROP INDEX "uq_IncidentInformationRequest_pending";
CREATE UNIQUE INDEX "uq_IncidentInformationRequest_pending"
    ON "IncidentInformationRequest" ("incidentId")
    WHERE "respondedAt" IS NULL AND "cancelledAt" IS NULL;
