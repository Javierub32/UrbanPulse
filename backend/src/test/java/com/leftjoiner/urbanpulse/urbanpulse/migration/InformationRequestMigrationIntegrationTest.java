package com.leftjoiner.urbanpulse.urbanpulse.migration;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.DriverManager;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

@Testcontainers
class InformationRequestMigrationIntegrationTest {
    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>(
            DockerImageName.parse("postgis/postgis:17-3.5").asCompatibleSubstituteFor("postgres"));

    @Test
    void restoresOnlyLatestRequestForReportedIncidents() throws Exception {
        flyway("12").migrate();
        try (var connection = DriverManager.getConnection(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
             var statement = connection.createStatement()) {
            statement.executeUpdate("""
                INSERT INTO "User" ("id") VALUES ('e0100000-0000-4000-8000-000000000001');
                INSERT INTO "Incident" ("id", "userId", "status") VALUES
                  ('e0200000-0000-4000-8000-000000000001', 'e0100000-0000-4000-8000-000000000001', 'REPORTED'),
                  ('e0200000-0000-4000-8000-000000000002', 'e0100000-0000-4000-8000-000000000001', 'VALIDATED');
                INSERT INTO "StatusChange" ("id", "incidentId", "userId", "comment", "reason", "changedAt") VALUES
                  ('e0300000-0000-4000-8000-000000000001', 'e0200000-0000-4000-8000-000000000001', 'e0100000-0000-4000-8000-000000000001', 'INFORMATION_REQUESTED', 'Antes', '2026-01-01'),
                  ('e0300000-0000-4000-8000-000000000002', 'e0200000-0000-4000-8000-000000000001', 'e0100000-0000-4000-8000-000000000001', 'INFORMATION_REQUESTED', 'Última', '2026-01-02'),
                  ('e0300000-0000-4000-8000-000000000003', 'e0200000-0000-4000-8000-000000000002', 'e0100000-0000-4000-8000-000000000001', 'INFORMATION_REQUESTED', 'Resuelta por revisión', '2026-01-02');
                """);
            flyway("13").migrate();
            try (var result = statement.executeQuery("SELECT \"incidentId\", \"reason\" FROM \"IncidentInformationRequest\"")) {
                assertTrue(result.next());
                assertEquals("e0200000-0000-4000-8000-000000000001", result.getString(1));
                assertEquals("Última", result.getString(2));
                assertFalse(result.next());
            }
            statement.executeUpdate("""
                INSERT INTO "IncidentInformationRequest" ("id", "incidentId", "requestedById", "reason", "requestedAt")
                VALUES ('e0400000-0000-4000-8000-000000000001', 'e0200000-0000-4000-8000-000000000002',
                        'e0100000-0000-4000-8000-000000000001', 'Sin respuesta', '2026-01-03');
                """);
            flyway("15").migrate();
            try (var result = statement.executeQuery("""
                SELECT "incidentId", "cancelledAt", "cancellationReason" FROM "IncidentInformationRequest" ORDER BY "incidentId"
                """)) {
                assertTrue(result.next());
                assertNull(result.getTimestamp(2));
                assertTrue(result.next());
                assertNotNull(result.getTimestamp(2));
                assertNotNull(result.getString(3));
                assertFalse(result.next());
            }
        }
    }

    private Flyway flyway(String version) {
        return Flyway.configure().dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .target(version).load();
    }
}
