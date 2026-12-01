package com.leftjoiner.urbanpulse.urbanpulse.controller;

import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.UserRole;
import com.leftjoiner.urbanpulse.urbanpulse.security.JwtService;
import com.leftjoiner.urbanpulse.urbanpulse.integration.openmeteo.OpenMeteoClient;
import com.leftjoiner.urbanpulse.urbanpulse.integration.openmeteo.OpenMeteoException;
import org.springframework.test.context.ActiveProfiles;

import com.leftjoiner.urbanpulse.urbanpulse.entity.UserEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.IncidentStatus;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.Priority;
import com.leftjoiner.urbanpulse.urbanpulse.repository.IncidentRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.UserRepository;
import java.util.UUID;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Point;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.Mockito.when;

@Testcontainers
@ActiveProfiles("test")
@SpringBootTest(properties = "spring.docker.compose.enabled=false")
@AutoConfigureMockMvc
class IncidentPersistenceIntegrationTest {
    @Container static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>(
        DockerImageName.parse("postgis/postgis:17-3.5").asCompatibleSubstituteFor("postgres"));
    @DynamicPropertySource static void databaseProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }
    @Autowired MockMvc mockMvc;
    @Autowired UserRepository users;
    @Autowired JwtService jwtService;
    @Autowired IncidentRepository incidents;
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;
    @MockitoBean OpenMeteoClient openMeteoClient;

    @Test
    void mapGroupsAndFiltersMoreThanFiftyIncidents() throws Exception {
        UserEntity user = new UserEntity();
        user.setActive(true);
        user.setRole(UserRole.CITIZEN);
        user = users.saveAndFlush(user);
        String token = jwtService.issue(user.getId(), user.getRole());
        jdbc.update("""
            INSERT INTO "Incident" ("id", "userId", "title", "category", "status", "location")
            SELECT gen_random_uuid(), ?, 'Prueba', 'PUBLIC_ROAD', 'REPORTED',
                   ST_SetSRID(ST_MakePoint(10 + n * 0.001, 10), 4326)
            FROM generate_series(1, 60) n
            """, user.getId());
        String body = mockMvc.perform(get("/api/incidents/map").header("Authorization", "Bearer " + token)
                .param("west", "9.9").param("south", "9.9").param("east", "10.1").param("north", "10.1")
                .param("zoom", "20").param("category", "PUBLIC_ROAD").param("status", "REPORTED"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var data = JsonMapper.builder().build().readTree(body);
        int singles = 0, total = 0;
        for (var item : data) {
            total += item.path("count").asInt();
            if ("incident".equals(item.path("type").asString())) singles++;
        }
        assertEquals(60, total);
        assertTrue(singles <= 50);
        mockMvc.perform(get("/api/incidents/map").header("Authorization", "Bearer " + token)
                .param("west", "9.9").param("south", "9.9").param("east", "10.1").param("north", "10.1")
                .param("zoom", "12").param("category", "WASTE"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        jdbc.update("""
            INSERT INTO "Incident" ("id", "userId", "title", "category", "status", "location")
            VALUES (gen_random_uuid(), ?, 'Punto A', 'WASTE', 'REPORTED', ST_SetSRID(ST_MakePoint(10.0001, 12), 4326)),
                   (gen_random_uuid(), ?, 'Punto B', 'WASTE', 'REPORTED', ST_SetSRID(ST_MakePoint(10.0005, 12), 4326))
            """, user.getId(), user.getId());
        mockMvc.perform(get("/api/incidents/map").header("Authorization", "Bearer " + token)
                .param("west", "10").param("south", "11.9").param("east", "10.1").param("north", "12.1").param("zoom", "16"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].type").value("incident"))
                .andExpect(jsonPath("$[1].type").value("incident"));
        // Dos grupos en celdas vecinas, con centros casi coincidentes en pantalla.
        jdbc.update("""
            INSERT INTO "Incident" ("id", "userId", "title", "category", "status", "location")
            SELECT gen_random_uuid(), ?, 'Grupo cercano', 'WASTE', 'REPORTED',
                ST_SetSRID(ST_MakePoint(floor(175.6 / (360.0 * 24.0 / (512.0 * power(2, 11))))
                    * (360.0 * 24.0 / (512.0 * power(2, 11))) - 180
                    + CASE WHEN n <= 2 THEN -0.00001 ELSE 0.00001 END, 13), 4326)
            FROM generate_series(1, 4) n
            """, user.getId());
        mockMvc.perform(get("/api/incidents/map").header("Authorization", "Bearer " + token)
                .param("west", "-4.5").param("south", "12.9").param("east", "-4.3").param("north", "13.1").param("zoom", "11"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].count").value(4));
        jdbc.update("""
            INSERT INTO "Incident" ("id", "userId", "title", "category", "status", "location")
            SELECT gen_random_uuid(), ?, 'Misma ubicación', 'PUBLIC_ROAD', 'REPORTED',
                   ST_SetSRID(ST_MakePoint(11, 11), 4326) FROM generate_series(1, 55)
            """, user.getId());
        mockMvc.perform(get("/api/incidents/map").header("Authorization", "Bearer " + token)
                .param("west", "10.9").param("south", "10.9").param("east", "11.1").param("north", "11.1").param("zoom", "22"))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].count").value(55))
                .andExpect(jsonPath("$[0].type").value("cluster"));
        mockMvc.perform(get("/api/incidents/map-members").header("Authorization", "Bearer " + token)
                .param("west", "11").param("south", "11").param("east", "11").param("north", "11").param("page", "0"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(50));
        mockMvc.perform(get("/api/incidents/map-members").header("Authorization", "Bearer " + token)
                .param("west", "11").param("south", "11").param("east", "11").param("north", "11").param("page", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(5));
        mockMvc.perform(get("/api/incidents/map").header("Authorization", "Bearer " + token)
                .param("west", "20").param("south", "9").param("east", "10").param("north", "11").param("zoom", "12"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    void mapAndMembersApplyTheSameInclusiveDateFilter() throws Exception {
        UserEntity user = new UserEntity();
        user.setActive(true);
        user.setRole(UserRole.CITIZEN);
        user = users.saveAndFlush(user);
        String token = jwtService.issue(user.getId(), user.getRole());
        jdbc.update("""
            INSERT INTO "Incident" ("id", "userId", "title", "category", "status", "location", "registeredAt")
            SELECT gen_random_uuid(), ?, 'Fecha de prueba', 'WASTE', 'REPORTED',
                   ST_SetSRID(ST_MakePoint(-8, 9), 4326), stamp
            FROM (VALUES (TIMESTAMP '2026-01-01 00:00:00'), (TIMESTAMP '2026-01-07 00:00:00'),
                         (TIMESTAMP '2026-01-20 00:00:00'), (NULL::timestamp)) dates(stamp)
            """, user.getId());
        var request = get("/api/incidents/map").header("Authorization", "Bearer " + token).param("west", "-8.1").param("south", "8.9")
                .param("east", "-7.9").param("north", "9.1").param("zoom", "15")
                .param("category", "WASTE").param("status", "REPORTED");
        mockMvc.perform(request).andExpect(status().isOk()).andExpect(jsonPath("$[0].count").value(4));
        mockMvc.perform(get("/api/incidents/map").header("Authorization", "Bearer " + token).param("west", "-8.1").param("south", "8.9")
                .param("east", "-7.9").param("north", "9.1").param("zoom", "15")
                .param("category", "WASTE").param("status", "REPORTED").param("since", "2026-01-07T00:00:00Z"))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].count").value(2));
        mockMvc.perform(get("/api/incidents/map-members").header("Authorization", "Bearer " + token).param("west", "-8").param("south", "9")
                .param("east", "-8").param("north", "9").param("since", "2026-01-07T00:00:00Z")
                .param("category", "WASTE").param("status", "REPORTED"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2));
        mockMvc.perform(get("/api/incidents/map").header("Authorization", "Bearer " + token).param("west", "-8.1").param("south", "8.9")
                .param("east", "-7.9").param("north", "9.1").param("zoom", "15").param("since", "no-es-fecha"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void mapAndMembersShareExclusiveEndOfDateRange() throws Exception {
        UserEntity user = createUser(UserRole.CITIZEN);
        String token = jwtService.issue(user.getId(), user.getRole());
        jdbc.update("""
            INSERT INTO "Incident" ("id", "userId", "title", "category", "status", "location", "registeredAt")
            SELECT gen_random_uuid(), ?, 'Fecha', 'WASTE', 'REPORTED', ST_SetSRID(ST_MakePoint(-6, 8), 4326), stamp
            FROM (VALUES (TIMESTAMP '2026-01-07 00:00:00'), (TIMESTAMP '2026-01-07 23:59:59'),
                         (TIMESTAMP '2026-01-08 00:00:00')) dates(stamp)
            """, user.getId());
        mockMvc.perform(get("/api/incidents/map").header("Authorization", "Bearer " + token)
                .param("west", "-6.1").param("south", "7.9").param("east", "-5.9").param("north", "8.1").param("zoom", "15")
                .param("since", "2026-01-07T00:00:00Z").param("until", "2026-01-08T00:00:00Z"))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].count").value(2));
        mockMvc.perform(get("/api/incidents/map-members").header("Authorization", "Bearer " + token)
                .param("west", "-6").param("south", "8").param("east", "-6").param("north", "8")
                .param("since", "2026-01-07T00:00:00Z").param("until", "2026-01-08T00:00:00Z"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2));
        mockMvc.perform(get("/api/incidents/map").header("Authorization", "Bearer " + token)
                .param("west", "-6.1").param("south", "7.9").param("east", "-5.9").param("north", "8.1").param("zoom", "15")
                .param("since", "2026-01-08T00:00:00Z").param("until", "2026-01-07T00:00:00Z"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void statusGroupsFilterMapAndClusterMembersConsistently() throws Exception {
        UserEntity user = createUser(UserRole.CITIZEN);
        UserEntity other = createUser(UserRole.CITIZEN);
        String token = jwtService.issue(user.getId(), user.getRole());
        jdbc.update("""
            INSERT INTO "Incident" ("id", "userId", "title", "category", "status", "location")
            VALUES (gen_random_uuid(), ?, 'Activo', 'WASTE', 'REPORTED', ST_SetSRID(ST_MakePoint(-7, 8), 4326)),
                   (gen_random_uuid(), ?, 'Resuelto', 'WASTE', 'RESOLVED', ST_SetSRID(ST_MakePoint(-7, 8), 4326)),
                   (gen_random_uuid(), ?, 'Cerrado', 'WASTE', 'CLOSED', ST_SetSRID(ST_MakePoint(-7, 8), 4326)),
                   (gen_random_uuid(), ?, 'Rechazado', 'WASTE', 'REJECTED', ST_SetSRID(ST_MakePoint(-7, 8), 4326)),
                   (gen_random_uuid(), ?, 'Ajeno', 'WASTE', 'RESOLVED', ST_SetSRID(ST_MakePoint(-7, 8), 4326))
            """, user.getId(), user.getId(), user.getId(), user.getId(), other.getId());
        for (String group : new String[] {"ACTIVE", "RESOLVED"}) {
            int count = group.equals("ACTIVE") ? 1 : 2;
            mockMvc.perform(get("/api/incidents/map").header("Authorization", "Bearer " + token)
                    .param("west", "-7.1").param("south", "7.9").param("east", "-6.9").param("north", "8.1")
                    .param("zoom", "15").param("statusGroup", group))
                    .andExpect(status().isOk()).andExpect(jsonPath("$[0].count").value(count));
            mockMvc.perform(get("/api/incidents/map-members").header("Authorization", "Bearer " + token)
                    .param("west", "-7").param("south", "8").param("east", "-7").param("north", "8")
                    .param("statusGroup", group))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(count));
        }
        mockMvc.perform(get("/api/incidents/map").header("Authorization", "Bearer " + token)
                .param("west", "-7.1").param("south", "7.9").param("east", "-6.9").param("north", "8.1")
                .param("zoom", "15").param("statusGroup", "OTHER"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void documentsIncidentResponsesAndErrorExtensions() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paths['/api/incidents/create'].post.responses['201']").exists())
                .andExpect(jsonPath("$.paths['/api/incidents/create'].post.responses['400'].content['application/problem+json']").exists())
                .andExpect(jsonPath("$.paths['/api/incidents/create'].post.responses['401']").exists())
                .andExpect(jsonPath("$.paths['/api/incidents/create'].post.responses['500']").exists())
                .andExpect(jsonPath("$.components.schemas.ProblemResponse.properties.code").exists())
                .andExpect(jsonPath("$.components.schemas.ProblemResponse.properties.errors").exists());
    }

    @Test
    void rolesAndAssignmentsConstrainDetailsListsAndMapBeforeGrouping() throws Exception {
        UserEntity owner = createUser(UserRole.CITIZEN);
        UserEntity other = createUser(UserRole.CITIZEN);
        UserEntity operator = createUser(UserRole.OPERATOR);
        UserEntity technician = createUser(UserRole.TECHNICIAN);
        UserEntity unrelatedTechnician = createUser(UserRole.TECHNICIAN);
        UserEntity administrator = createUser(UserRole.ADMINISTRATOR);
        UserEntity analyst = createUser(UserRole.ANALYST);
        UUID ownId = UUID.randomUUID();
        UUID otherId = UUID.randomUUID();
        jdbc.update("""
            INSERT INTO "Incident" ("id", "userId", "title", "category", "status", "location")
            VALUES (?, ?, 'Propia', 'PUBLIC_ROAD', 'REPORTED', ST_SetSRID(ST_MakePoint(42, 20), 4326)),
                   (?, ?, 'Ajena', 'PUBLIC_ROAD', 'REPORTED', ST_SetSRID(ST_MakePoint(42, 20), 4326))
            """, ownId, owner.getId(), otherId, other.getId());
        jdbc.update("""
            INSERT INTO "Assignment" ("incidentId", "technicianId", "status")
            VALUES (?, ?, 'COMPLETED'), (?, ?, 'CANCELLED')
            """, otherId, technician.getId(), otherId, technician.getId());

        String ownerToken = jwtService.issue(owner.getId(), owner.getRole());
        String operatorToken = jwtService.issue(operator.getId(), operator.getRole());
        String technicianToken = jwtService.issue(technician.getId(), technician.getRole());
        String unrelatedToken = jwtService.issue(unrelatedTechnician.getId(), unrelatedTechnician.getRole());
        mockMvc.perform(get("/api/incidents/{id}", ownId)).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/incidents/{id}", ownId).header("Authorization", "Bearer " + ownerToken)).andExpect(status().isOk());
        mockMvc.perform(get("/api/incidents/{id}", otherId).header("Authorization", "Bearer " + ownerToken)).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/incidents/{id}", otherId).header("Authorization", "Bearer " + operatorToken)).andExpect(status().isOk());
        mockMvc.perform(get("/api/incidents/{id}", otherId).header("Authorization", "Bearer " + technicianToken)).andExpect(status().isOk());
        mockMvc.perform(get("/api/incidents/{id}", ownId).header("Authorization", "Bearer " + technicianToken)).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/incidents/{id}", otherId).header("Authorization", "Bearer " + unrelatedToken)).andExpect(status().isNotFound());
        for (UserEntity staff : java.util.List.of(administrator, analyst)) {
            String token = jwtService.issue(staff.getId(), staff.getRole());
            mockMvc.perform(get("/api/incidents/{id}", ownId).header("Authorization", "Bearer " + token)).andExpect(status().isOk());
            mockMvc.perform(get("/api/incidents/public").header("Authorization", "Bearer " + token)).andExpect(status().isOk());
            mockMvc.perform(get("/api/incidents").header("Authorization", "Bearer " + token)).andExpect(status().isOk());
            mockMvc.perform(get("/api/incidents/summary").header("Authorization", "Bearer " + token)).andExpect(status().isOk());
            mockMvc.perform(post("/api/operator/reviews/{id}/validate", ownId).header("Authorization", "Bearer " + token)).andExpect(status().isForbidden());
        }
        mockMvc.perform(get("/api/incidents/public")).andExpect(status().isUnauthorized());
        String ownerList = mockMvc.perform(get("/api/incidents/public").header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertTrue(ownerList.contains(ownId.toString()));
        assertFalse(ownerList.contains(otherId.toString()));
        String techList = mockMvc.perform(get("/api/incidents/public").header("Authorization", "Bearer " + technicianToken))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertTrue(techList.contains(otherId.toString()));
        assertFalse(techList.contains(ownId.toString()));
        mockMvc.perform(get("/api/incidents").header("Authorization", "Bearer " + technicianToken))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].id").value(otherId.toString()));
        mockMvc.perform(get("/api/incidents").header("Authorization", "Bearer " + unrelatedToken))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(0));
        mockMvc.perform(get("/api/incidents").header("Authorization", "Bearer " + operatorToken).param("size", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.nextPageToken").isString());
        for (var entry : java.util.Map.of(ownerToken, 1, technicianToken, 1, operatorToken, 2, unrelatedToken, 0).entrySet()) {
            String mapBody = mockMvc.perform(get("/api/incidents/map").header("Authorization", "Bearer " + entry.getKey())
                    .param("west", "41.9").param("south", "19.9").param("east", "42.1").param("north", "20.1").param("zoom", "15"))
                    .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
            int count = 0;
            for (var item : JsonMapper.builder().build().readTree(mapBody)) count += item.path("count").asInt();
            assertEquals(entry.getValue(), count);
            mockMvc.perform(get("/api/incidents/map-members").header("Authorization", "Bearer " + entry.getKey())
                    .param("west", "42").param("south", "20").param("east", "42").param("north", "20"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(entry.getValue()));
        }
        mockMvc.perform(get("/api/incidents/map")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/incidents/map-members")).andExpect(status().isUnauthorized());
    }

    @Test
    void cursorKeepsItsPositionWhenAnIncidentArrivesAndOrdersEqualDatesById() throws Exception {
        var owner = createUser(UserRole.CITIZEN);
        var other = createUser(UserRole.CITIZEN);
        String auth = "Bearer " + jwtService.issue(owner.getId(), owner.getRole());
        LocalDateTime date = LocalDateTime.parse("2026-01-05T12:00:00.123456");
        UUID first = UUID.fromString("00000000-1111-aaaa-aaaa-000000000003");
        UUID second = UUID.fromString("00000000-1111-aaaa-aaaa-000000000002");
        UUID third = UUID.fromString("00000000-1111-aaaa-aaaa-000000000001");
        UUID undated = UUID.fromString("00000000-1111-aaaa-aaaa-000000000004");
        UUID inserted = UUID.fromString("00000000-1111-aaaa-aaaa-000000000005");
        insertListIncident(first, owner.getId(), date, "Farola", "Calle Málaga");
        insertListIncident(second, owner.getId(), date, "Málaga", null);
        insertListIncident(third, owner.getId(), date, "Málaga", null);
        insertListIncident(undated, owner.getId(), null, "Málaga", null);
        insertListIncident(UUID.randomUUID(), owner.getId(), date.plusDays(1), "Otra ciudad", null);
        insertListIncident(UUID.randomUUID(), other.getId(), date.plusDays(1), "Málaga", null);

        String body = mockMvc.perform(get("/api/incidents").header("Authorization", auth)
                        .param("size", "2").param("q", " MALAGA ").param("category", "STREET_LIGHTING")
                        .param("status", "REPORTED", "REOPENED").param("includeTotal", "true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.items[0].id").value(first.toString()))
                .andExpect(jsonPath("$.items[0].normalizedAddress").value("Calle Málaga"))
                .andExpect(jsonPath("$.items[1].id").value(second.toString()))
                .andExpect(jsonPath("$.totalElements").value(4))
                .andReturn().getResponse().getContentAsString();
        String cursor = JsonMapper.builder().build().readTree(body).path("nextPageToken").asString();
        assertFalse(cursor.isBlank());

        insertListIncident(inserted, owner.getId(), date.plusDays(2), "Málaga", null);
        mockMvc.perform(get("/api/incidents").header("Authorization", auth)
                        .param("size", "2").param("q", " MALAGA ").param("category", "STREET_LIGHTING")
                        .param("status", "REPORTED", "REOPENED").param("pageToken", cursor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.items[0].id").value(third.toString()))
                .andExpect(jsonPath("$.items[1].id").value(undated.toString()))
                .andExpect(jsonPath("$.nextPageToken").doesNotExist());
        mockMvc.perform(get("/api/incidents").header("Authorization", auth).param("size", "2")
                        .param("q", "malaga").param("since", "2026-01-07T12:00:00.123456Z")
                        .param("until", "2026-01-08T00:00:00Z"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].id").value(inserted.toString()));
        mockMvc.perform(get("/api/incidents").header("Authorization", auth).param("q", "sin resultados"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(0));
        mockMvc.perform(get("/api/incidents").header("Authorization", auth).param("size", "101"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_PAGINATION"));
        mockMvc.perform(get("/api/incidents").header("Authorization", auth).param("pageToken", "mal%formado"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_PAGINATION"));
        mockMvc.perform(get("/api/incidents")).andExpect(status().isUnauthorized());
    }

    @Test
    void summaryCountsOnlyAccessibleIncidentsAndGroupsDaysInTheRequestedZone() throws Exception {
        var owner = createUser(UserRole.CITIZEN);
        var other = createUser(UserRole.CITIZEN);
        String auth = "Bearer " + jwtService.issue(owner.getId(), owner.getRole());
        LocalDate day = LocalDate.now(ZoneId.of("Europe/Madrid")).minusDays(1);
        LocalDateTime utcTime = day.minusDays(1).atTime(23, 30);
        insertListIncident(UUID.randomUUID(), owner.getId(), utcTime, "Farola", null);
        insertListIncident(UUID.randomUUID(), owner.getId(), null, "Sin fecha", null);
        insertListIncident(UUID.randomUUID(), other.getId(), utcTime, "Otra cuenta", null);

        mockMvc.perform(get("/api/incidents/summary").header("Authorization", auth).param("zone", "Europe/Madrid"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.byStatus.REPORTED").value(2))
                .andExpect(jsonPath("$.byCategory.STREET_LIGHTING").value(2))
                .andExpect(jsonPath("$.byDay['" + day + "']").value(1));
    }

    @Test
    void operatorFiltersPriorityDistrictAndActiveDepartmentBeforePagingAndPermissions() throws Exception {
        var owner = createUser(UserRole.CITIZEN);
        var other = createUser(UserRole.CITIZEN);
        var technician = createUser(UserRole.TECHNICIAN);
        var operator = createUser(UserRole.OPERATOR);
        String operatorAuth = "Bearer " + jwtService.issue(operator.getId(), operator.getRole());
        String ownerAuth = "Bearer " + jwtService.issue(owner.getId(), owner.getRole());
        String techAuth = "Bearer " + jwtService.issue(technician.getId(), technician.getRole());
        String district = "Distrito " + UUID.randomUUID();
        String department = "Departamento " + UUID.randomUUID();
        String query = UUID.randomUUID().toString();
        var date = LocalDateTime.parse("2026-01-05T12:00:00");
        UUID first = UUID.randomUUID(), second = UUID.randomUUID(), completed = UUID.randomUUID();
        for (UUID id : new UUID[] {first, second, completed}) {
            insertListIncident(id, id.equals(second) ? other.getId() : owner.getId(), date, query, null);
            jdbc.update("UPDATE \"Incident\" SET \"district\" = ?, \"priority\" = 'HIGH' WHERE \"id\" = ?", district, id);
        }
        for (UUID id : new UUID[] {first, second, completed}) {
            jdbc.update("INSERT INTO \"Assignment\" (\"incidentId\", \"technicianId\", \"department\", \"status\") VALUES (?, ?, ?, CAST(? AS \"AssignmentStatus\"))",
                    id, technician.getId(), department, id.equals(completed) ? "COMPLETED" : "PENDING");
        }
        String body = mockMvc.perform(get("/api/incidents").header("Authorization", operatorAuth)
                        .param("size", "1").param("q", query).param("category", "STREET_LIGHTING")
                        .param("status", "REPORTED").param("since", "2026-01-05T00:00:00Z")
                        .param("until", "2026-01-06T00:00:00Z").param("priority", "HIGH")
                        .param("district", district).param("department", department).param("includeTotal", "true"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.totalElements").value(2)).andReturn().getResponse().getContentAsString();
        String cursor = JsonMapper.builder().build().readTree(body).path("nextPageToken").asString();
        mockMvc.perform(get("/api/incidents").header("Authorization", operatorAuth)
                        .param("size", "1").param("q", query).param("category", "STREET_LIGHTING")
                        .param("status", "REPORTED").param("since", "2026-01-05T00:00:00Z")
                        .param("until", "2026-01-06T00:00:00Z").param("priority", "HIGH")
                        .param("district", district).param("department", department).param("pageToken", cursor))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.nextPageToken").doesNotExist());
        for (String auth : new String[] {ownerAuth, techAuth}) {
            mockMvc.perform(get("/api/incidents").header("Authorization", auth).param("q", query)
                            .param("priority", "HIGH").param("district", district).param("department", department))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(auth.equals(ownerAuth) ? 1 : 2));
        }
        mockMvc.perform(get("/api/incidents").header("Authorization", operatorAuth).param("q", query)
                        .param("priority", "LOW").param("district", district).param("department", department))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(0));
        mockMvc.perform(get("/api/incidents").header("Authorization", operatorAuth).param("priority", "INVALID"))
                .andExpect(status().isBadRequest());
        String options = mockMvc.perform(get("/api/incidents/filter-options").header("Authorization", operatorAuth))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertTrue(options.contains(district));
        assertTrue(options.contains(department));
        mockMvc.perform(get("/api/incidents/filter-options").header("Authorization", ownerAuth)).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/incidents/filter-options")).andExpect(status().isUnauthorized());
    }

    @Test
    void internalCommentsAreAvailableOnlyToAuthorizedStaffIncludingAssignedTeams() throws Exception {
        var citizen = createUser(UserRole.CITIZEN);
        var operator = createUser(UserRole.OPERATOR);
        var technician = createUser(UserRole.TECHNICIAN);
        var unrelated = createUser(UserRole.TECHNICIAN);
        var administrator = createUser(UserRole.ADMINISTRATOR);
        var analyst = createUser(UserRole.ANALYST);
        UUID incident = UUID.randomUUID();
        UUID team = UUID.fromString("e8100000-0000-4000-8000-000000000001");
        insertListIncident(incident, citizen.getId(), LocalDateTime.now(), "Prueba comentarios", null);
        jdbc.update("UPDATE \"Incident\" SET \"location\" = ST_SetSRID(ST_MakePoint(-4.42, 36.72), 4326) WHERE \"id\" = ?", incident);
        jdbc.update("UPDATE \"User\" SET \"teamId\" = ? WHERE \"id\" = ?", team, technician.getId());
        jdbc.update("INSERT INTO \"Assignment\" (\"incidentId\", \"teamId\", \"department\", \"team\", \"status\") VALUES (?, ?, 'Servicios urbanos', 'Alumbrado', 'PENDING')", incident, team);
        String url = "/api/incidents/" + incident + "/comments";
        for (var staff : java.util.List.of(operator, technician)) {
            String auth = "Bearer " + jwtService.issue(staff.getId(), staff.getRole());
            mockMvc.perform(post(url).header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                            .content("{\"body\":\"  Mensaje interno  \"}"))
                    .andExpect(status().isCreated()).andExpect(jsonPath("$.body").value("Mensaje interno"))
                    .andExpect(jsonPath("$.authorId").value(staff.getId().toString()))
                    .andExpect(jsonPath("$.createdAt").exists())
                    .andExpect(jsonPath("$.visibility").value("INTERNAL"));
            mockMvc.perform(get(url).header("Authorization", auth)).andExpect(status().isOk());
        }
        String operatorAuth = "Bearer " + jwtService.issue(operator.getId(), operator.getRole());
        mockMvc.perform(get(url).header("Authorization", operatorAuth)).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));
        for (var staff : java.util.List.of(administrator, analyst)) {
            String auth = "Bearer " + jwtService.issue(staff.getId(), staff.getRole());
            mockMvc.perform(get(url).header("Authorization", auth)).andExpect(status().isOk());
            mockMvc.perform(post(url).header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"body\":\"No permitido\"}")).andExpect(status().isForbidden());
        }
        mockMvc.perform(post(url).header("Authorization", operatorAuth).contentType(MediaType.APPLICATION_JSON)
                .content("{\"body\":\"   \"}")).andExpect(status().isBadRequest());
        mockMvc.perform(post(url).header("Authorization", operatorAuth).contentType(MediaType.APPLICATION_JSON)
                .content("{\"body\":\"" + "x".repeat(2001) + "\"}")).andExpect(status().isBadRequest());
        String citizenAuth = "Bearer " + jwtService.issue(citizen.getId(), citizen.getRole());
        mockMvc.perform(get(url).header("Authorization", citizenAuth)).andExpect(status().isForbidden());
        mockMvc.perform(post(url).header("Authorization", citizenAuth).contentType(MediaType.APPLICATION_JSON)
                .content("{\"body\":\"No permitido\"}")).andExpect(status().isForbidden());
        String otherAuth = "Bearer " + jwtService.issue(unrelated.getId(), unrelated.getRole());
        mockMvc.perform(get(url).header("Authorization", otherAuth)).andExpect(status().isNotFound());
        mockMvc.perform(post(url).header("Authorization", otherAuth).contentType(MediaType.APPLICATION_JSON)
                .content("{\"body\":\"No permitido\"}")).andExpect(status().isNotFound());
        String detail = mockMvc.perform(get("/api/incidents/{id}", incident).header("Authorization", citizenAuth))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertFalse(detail.contains("Mensaje interno"));
        jdbc.update("UPDATE \"Incident\" SET \"status\" = 'CLOSED' WHERE \"id\" = ?", incident);
        mockMvc.perform(post(url).header("Authorization", operatorAuth).contentType(MediaType.APPLICATION_JSON)
                .content("{\"body\":\"No permitido\"}")).andExpect(status().isConflict());
        mockMvc.perform(get(url)).andExpect(status().isUnauthorized());
    }

    private void insertListIncident(UUID id, UUID owner, LocalDateTime registeredAt, String title, String address) {
        jdbc.update("""
            INSERT INTO "Incident" ("id", "userId", "title", "normalizedAddress", "category", "status", "registeredAt")
            VALUES (?, ?, ?, ?, 'STREET_LIGHTING', 'REPORTED', ?)
            """, id, owner, title, address, registeredAt);
    }

    private UserEntity createUser(UserRole role) {
        UserEntity user = new UserEntity();
        user.setActive(true);
        user.setRole(role);
        return users.saveAndFlush(user);
    }

    @Test
    void createsAndReadsIncidentFromPostgis() throws Exception {
        when(openMeteoClient.fetchPrecipitation(anyDouble(), anyDouble(), any(Instant.class)))
                .thenThrow(new OpenMeteoException("Weather service unavailable."));
        when(openMeteoClient.fetchAirQuality(anyDouble(), anyDouble(), any(Instant.class)))
                .thenThrow(new OpenMeteoException("Air quality service unavailable."));
        UserEntity user = new UserEntity();
        user.setActive(true);
        user.setRole(UserRole.CITIZEN);
        user = users.saveAndFlush(user);
        String body = mockMvc.perform(post("/api/incidents/create").header("Authorization", "Bearer " + jwtService.issue(user.getId(), user.getRole())).contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"title":"Farola","description":"Apagada",
                     "category":"STREET_LIGHTING","latitude":40.4,"longitude":-3.7,
                     "normalizedAddress":"Calle Prueba 1"}
                    """))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        UUID id = UUID.fromString(JsonMapper.builder().build().readTree(body).path("id").asString());
        var saved = incidents.findById(id).orElseThrow();
        assertEquals(IncidentStatus.REPORTED, saved.getStatus());
        assertEquals(Priority.MEDIUM, saved.getPriority());
        assertEquals(user.getId(), saved.getUser().getId());
        assertEquals("Calle Prueba 1", saved.getNormalizedAddress());
        Point point = (Point) saved.getLocation();
        assertEquals(4326, point.getSRID());
        assertEquals(-3.7, point.getX());
        assertEquals(40.4, point.getY());

        mockMvc.perform(get("/api/incidents/{id}", id).header("Authorization", "Bearer " + jwtService.issue(user.getId(), user.getRole())))
                .andExpect(status().isOk()).andExpect(jsonPath("$.description").value("Apagada"))
                .andExpect(jsonPath("$.priority").value("MEDIUM"))
                .andExpect(jsonPath("$.history").isArray());
        UserEntity other = new UserEntity();
        other.setActive(true);
        other.setRole(UserRole.CITIZEN);
        other = users.saveAndFlush(other);
        mockMvc.perform(get("/api/incidents/{id}", id).header("Authorization", "Bearer " + jwtService.issue(other.getId(), other.getRole())))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/incidents/{id}", id))
                .andExpect(status().isUnauthorized());

        String publicList = mockMvc.perform(get("/api/incidents/public").header("Authorization", "Bearer " + jwtService.issue(user.getId(), user.getRole())))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var entries = JsonMapper.builder().build().readTree(publicList);
        boolean found = false;
        for (var entry : entries) {
            if (id.toString().equals(entry.path("id").asString())) {
                assertEquals(40.4, entry.path("latitude").asDouble());
                assertEquals(-3.7, entry.path("longitude").asDouble());
                found = true;
            }
        }
        assertTrue(found, "La incidencia creada debe aparecer en el listado público");
    }

    @Test
    void createsIncidentWithoutStreetAndKeepsCoordinates() throws Exception {
        when(openMeteoClient.fetchPrecipitation(anyDouble(), anyDouble(), any(Instant.class)))
                .thenThrow(new OpenMeteoException("Weather service unavailable."));
        when(openMeteoClient.fetchAirQuality(anyDouble(), anyDouble(), any(Instant.class)))
                .thenThrow(new OpenMeteoException("Air quality service unavailable."));
        UserEntity user = createUser(UserRole.CITIZEN);
        String token = jwtService.issue(user.getId(), user.getRole());

        String body = mockMvc.perform(post("/api/incidents/create")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                            {"title":"Farola","description":"Apagada",
                             "category":"STREET_LIGHTING","latitude":40.4,"longitude":-3.7}
                            """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();

        UUID id = UUID.fromString(JsonMapper.builder().build().readTree(body).path("id").asString());
        var saved = incidents.findById(id).orElseThrow();
        assertNull(saved.getNormalizedAddress());
        Point point = (Point) saved.getLocation();
        assertEquals(-3.7, point.getX());
        assertEquals(40.4, point.getY());
    }
}
