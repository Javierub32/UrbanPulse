package com.leftjoiner.urbanpulse.urbanpulse.migration;

import java.sql.DriverManager;
import java.sql.SQLException;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@Testcontainers
class IncidentPriorityMigrationIntegrationTest {
    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>(
            DockerImageName.parse("postgis/postgis:17-3.5").asCompatibleSubstituteFor("postgres"));

    @Test
    void fillsOnlyMissingPrioritiesAndEnforcesTheDefault() throws SQLException {
        flywayAt("8").migrate();

        try (var connection = DriverManager.getConnection(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
             var statement = connection.createStatement()) {
            statement.executeUpdate("""
                    INSERT INTO "User" ("id") VALUES ('ed2d58b5-2602-4b6c-be62-ff36cf36a740')
                    """);
            statement.executeUpdate("""
                    INSERT INTO "Incident" ("userId", "title", "priority") VALUES
                        ('ed2d58b5-2602-4b6c-be62-ff36cf36a740', 'Priority missing', NULL),
                        ('ed2d58b5-2602-4b6c-be62-ff36cf36a740', 'Priority chosen', 'HIGH')
                    """);

            flywayAt("9").migrate();

            statement.executeUpdate("""
                    INSERT INTO "Incident" ("userId", "title")
                    VALUES ('ed2d58b5-2602-4b6c-be62-ff36cf36a740', 'Priority default')
                    """);
            try (var rows = statement.executeQuery("""
                    SELECT "priority"::text AS priority
                    FROM "Incident"
                    WHERE "userId" = 'ed2d58b5-2602-4b6c-be62-ff36cf36a740'
                    ORDER BY "title"
                    """)) {
                assertTrue(rows.next());
                assertEquals("HIGH", rows.getString("priority"));
                assertTrue(rows.next());
                assertEquals("MEDIUM", rows.getString("priority"));
                assertTrue(rows.next());
                assertEquals("MEDIUM", rows.getString("priority"));
            }

            var error = assertThrows(SQLException.class, () -> statement.executeUpdate("""
                    INSERT INTO "Incident" ("userId", "priority")
                    VALUES ('ed2d58b5-2602-4b6c-be62-ff36cf36a740', NULL)
                    """));
            assertEquals("23502", error.getSQLState());
        }
    }

    private Flyway flywayAt(String version) {
        return Flyway.configure()
                .dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .target(version)
                .load();
    }
}
