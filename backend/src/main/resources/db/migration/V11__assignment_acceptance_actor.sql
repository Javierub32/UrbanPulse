ALTER TABLE "Assignment" ADD COLUMN "acceptedById" UUID REFERENCES "User" ("id");

CREATE INDEX "idx_Assignment_acceptedById" ON "Assignment" ("acceptedById");
