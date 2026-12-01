package com.leftjoiner.urbanpulse.urbanpulse.security;

import java.util.HashMap;

import com.leftjoiner.urbanpulse.urbanpulse.entity.UserEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.UserRole;
import com.leftjoiner.urbanpulse.urbanpulse.repository.UserRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.IncidentRepository;
import io.jsonwebtoken.JwtBuilder;
import io.jsonwebtoken.Jwts;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.crypto.SecretKey;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.micrometer.metrics.test.autoconfigure.AutoConfigureMetrics;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;

@Testcontainers
@AutoConfigureMetrics
@ActiveProfiles("test")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.docker.compose.enabled=false")
class JwtAuthenticationIntegrationTest {
    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>(
            DockerImageName.parse("postgis/postgis:17-3.5").asCompatibleSubstituteFor("postgres"));

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @LocalServerPort private int port;
    @org.springframework.test.context.bean.override.mockito.MockitoSpyBean private UserRepository users;
    @Autowired private IncidentRepository incidents;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired private PasswordEncoder encoder;
    @Autowired private JwtService jwtService;
    @Autowired private SecretKey jwtSigningKey;
    private final JsonMapper json = JsonMapper.builder().build();
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

    @Test
    void loginIssuesBearerAndMeReturnsCurrentPublicUserWithoutCreatingSession() throws Exception {
        UserEntity user = user(UserRole.CITIZEN);
        var login = login(user);
        assertEquals(200, login.statusCode());
        var body = json.readTree(login.body());
        assertEquals("Bearer", body.path("tokenType").asString());
        assertEquals(900, body.path("expiresIn").asInt());
        assertEquals(user.getId().toString(), body.path("user").path("id").asString());
        String token = body.path("accessToken").asString();
        assertEquals(user.getId(), jwtService.validate(token).getId());
        assertTrue(login.headers().firstValue("cache-control").orElse("").contains("no-store"));

        var me = send(request("/api/auth/me").header("Authorization", "Bearer " + token).GET());
        assertEquals(200, me.statusCode());
        assertEquals(body.path("user"), json.readTree(me.body()));
        assertFalse(me.body().contains(user.getPasswordHash()));
        assertTrue(me.headers().firstValue("cache-control").orElse("").contains("no-store"));
        assertTrue(me.headers().allValues("Set-Cookie").isEmpty());
        assertTrue(login.headers().allValues("Set-Cookie").isEmpty());
        assertUnauthenticated(send(request("/api/auth/me").GET()));
    }

    @Test
    void meRejectsMissingDeletedInactiveOrRolelessAccounts() throws Exception {
        UserEntity user = user(UserRole.CITIZEN);
        String token = token(user);
        user.setActive(false);
        users.saveAndFlush(user);
        assertUnauthenticated(me(token));
        user.setActive(true);
        user.setRole(null);
        users.saveAndFlush(user);
        assertUnauthenticated(me(token));
        users.deleteById(user.getId());
        assertUnauthenticated(me(token));
        assertUnauthenticated(me(jwtService.issue(UUID.randomUUID(), UserRole.CITIZEN)));
    }

    @Test
    void deactivatedAccountsCannotCreateIncidentsWithAnEarlierToken() throws Exception {
        UserEntity author = user(UserRole.CITIZEN);
        String token = token(author);
        long before = incidents.count();
        author.setActive(false);
        users.saveAndFlush(author);
        org.mockito.Mockito.clearInvocations(users);

        var response = send(request("/api/incidents/create").header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(Map.of(
                        "title", "Farola", "description", "Apagada", "category", "STREET_LIGHTING",
                        "latitude", 40.4, "longitude", -3.7)))));

        assertUnauthenticated(response);
        assertEquals(before, incidents.count());
        org.mockito.Mockito.verify(users, org.mockito.Mockito.times(1)).findById(author.getId());
        org.mockito.Mockito.verifyNoMoreInteractions(users);
        assertFalse(response.body().contains(author.getId().toString()));
    }

    @Test
    void roleChangesImmediatelyInvalidateOldTokenAndDeniedRolesReceive403() throws Exception {
        UserEntity user = user(UserRole.CITIZEN);
        String token = token(user);
        user.setRole(UserRole.OPERATOR);
        users.saveAndFlush(user);

        var me = me(token);
        assertUnauthenticated(me);
        org.mockito.Mockito.clearInvocations(users);
        var oldTokenRequest = send(request("/api/incidents/create").header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString("{}")));
        assertUnauthenticated(oldTokenRequest);
        org.mockito.Mockito.verify(users).findById(user.getId());
        token = token(user);
        var denied = send(request("/api/incidents/create").header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString("{}")));
        assertEquals(403, denied.statusCode());
        assertEquals("ACCESS_DENIED", json.readTree(denied.body()).path("code").asString());
    }

    @Test
    void revokedOperatorTokenCannotReadAnIncidentAfterRoleReduction() throws Exception {
        UserEntity operator = user(UserRole.OPERATOR);
        String token = token(operator);
        operator.setRole(UserRole.CITIZEN);
        users.saveAndFlush(operator);
        var response = send(request("/api/incidents/" + UUID.randomUUID())
                .header("Authorization", "Bearer " + token).GET());
        assertUnauthenticated(response);
    }

    @Test
    void incidentAuthorAlwaysComesFromBearerEvenWhenBodyAttemptsImpersonation() throws Exception {
        UserEntity author = user(UserRole.CITIZEN);
        UserEntity anotherCitizen = user(UserRole.CITIZEN);
        String token = token(author);
        Map<String, Object> fields = new HashMap<>(Map.of("title", "Farola",
                "description", "Apagada", "category", "STREET_LIGHTING", "latitude", 40.4, "longitude", -3.7));
        for (boolean injectUserId : List.of(false, true)) {
            if (injectUserId) fields.put("userId", anotherCitizen.getId().toString());
            var response = send(request("/api/incidents/create").header("Authorization", "Bearer " + token)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(fields))));
            assertEquals(201, response.statusCode());
            var body = json.readTree(response.body());
            assertEquals(author.getId().toString(), body.path("userId").asString());
            var incident = incidents.findById(UUID.fromString(body.path("id").asString())).orElseThrow();
            assertEquals(author.getId(), incident.getUser().getId());
        }
    }

    @Test
    void creatingIncidentsRequiresBearerBeforeValidatingTheBody() throws Exception {
        assertUnauthenticated(send(request("/api/incidents/create").header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString("{}"))));
    }

    @ParameterizedTest
    @ValueSource(strings = {"OPERATOR", "TECHNICIAN", "ADMINISTRATOR", "ANALYST"})
    void staffRolesCanReadTheirOwnIdentityButCannotCreateCitizenIncidents(String role) throws Exception {
        String token = token(user(UserRole.valueOf(role)));
        assertEquals(200, me(token).statusCode());
        var response = send(request("/api/incidents/create").header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString("{}")));
        assertEquals(403, response.statusCode());
    }

    @Test
    void invalidSignaturesClaimsAndAlgorithmsReceiveTheSameSafe401() throws Exception {
        UserEntity user = user(UserRole.CITIZEN);
        String valid = token(user);
        String[] parts = valid.split("\\.");
        parts[2] = (parts[2].startsWith("A") ? "B" : "A") + parts[2].substring(1);
        for (String token : List.of(
                String.join(".", parts),
                claims(user).signWith(Jwts.SIG.HS256.key().build(), Jwts.SIG.HS256).compact(),
                claims(user).issuer("other-issuer").signWith(jwtSigningKey, Jwts.SIG.HS256).compact(),
                claims(user).audience().clear().add("other-api").and().signWith(jwtSigningKey, Jwts.SIG.HS256).compact(),
                claims(user).expiration(Date.from(Instant.now().minusSeconds(1))).signWith(jwtSigningKey, Jwts.SIG.HS256).compact(),
                claims(user).subject("not-a-uuid").signWith(jwtSigningKey, Jwts.SIG.HS256).compact(),
                claims(user).claim("role", "SUPERADMIN").signWith(jwtSigningKey, Jwts.SIG.HS256).compact(),
                claims(user).signWith(Jwts.SIG.HS512.key().build(), Jwts.SIG.HS512).compact(),
                claims(user).compact())) {
            var response = me(token);
            assertUnauthenticated(response);
            assertFalse(response.body().contains(token));
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"Bearer ", "Bearer not-a-jwt", "Basic abc", "Bearer a b", "Bearer x,y"})
    void rejectsMalformedAuthorizationHeaders(String header) throws Exception {
        assertUnauthenticated(send(request("/api/auth/me").header("Authorization", header).GET()));
    }

    @Test
    void refusesCookiesQueryTokensAndRepeatedAuthorizationHeaders() throws Exception {
        String token = token(user(UserRole.CITIZEN));
        assertUnauthenticated(send(request("/api/auth/me").header("Cookie", "jwtToken=" + token).GET()));
        assertUnauthenticated(send(request("/api/auth/me?access_token=" + token).GET()));
        assertUnauthenticated(send(request("/api/auth/me").header("Authorization", "Bearer " + token)
                .header("Authorization", "Bearer " + token).GET()));
    }

    @Test
    void staleBearerDoesNotPreventPublicLoginOrRegistration() throws Exception {
        UserEntity user = user(UserRole.CITIZEN);
        var login = send(request("/api/auth/login").header("Authorization", "Bearer old-token")
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(
                        json.writeValueAsString(Map.of("email", user.getEmail(), "password", "test-password")))));
        assertEquals(200, login.statusCode());
        var register = send(request("/api/auth/register").header("Authorization", "Bearer old-token")
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(
                        json.writeValueAsString(Map.of("name", "New citizen", "email", UUID.randomUUID() + "@example.com",
                                "password", "test-password")))));
        assertEquals(201, register.statusCode());
    }

    @Test
    void corsOnlyAllowsConfiguredWebOriginsWithoutCookies() throws Exception {
        var allowed = send(request("/api/auth/me").header("Origin", "http://localhost:8081")
                .header("Access-Control-Request-Method", "GET").header("Access-Control-Request-Headers", "authorization")
                .method("OPTIONS", HttpRequest.BodyPublishers.noBody()));
        assertEquals(200, allowed.statusCode());
        assertEquals("http://localhost:8081", allowed.headers().firstValue("Access-Control-Allow-Origin").orElseThrow());
        assertTrue(allowed.headers().firstValue("Access-Control-Allow-Credentials").isEmpty());
        var denied = send(request("/api/auth/me").header("Origin", "https://unknown.example.com")
                .header("Access-Control-Request-Method", "GET").method("OPTIONS", HttpRequest.BodyPublishers.noBody()));
        assertEquals(403, denied.statusCode());
        assertTrue(denied.headers().firstValue("Access-Control-Allow-Origin").isEmpty());
    }

    @Test
    void healthAndApiDocsArePublicButOtherActuatorAndUnknownRoutesAreNot() throws Exception {
        assertEquals(200, send(request("/actuator/health").GET()).statusCode());
        var docs = send(request("/v3/api-docs").GET());
        assertEquals(200, docs.statusCode());
        var spec = json.readTree(docs.body());
        assertEquals("bearer", spec.path("components").path("securitySchemes").path("bearerAuth").path("scheme").asString());
        assertTrue(spec.path("paths").path("/api/auth/me").path("get").has("security"));
        assertTrue(spec.path("paths").path("/api/auth/login").path("post").path("responses").has("200"));
        assertFalse(spec.path("paths").path("/api/auth/register").path("post").path("responses").has("401"));
        assertFalse(spec.path("paths").path("/api/auth/login").path("post").path("responses").has("403"));
        assertFalse(spec.path("components").path("schemas").path("IncidentRequest").path("properties").has("userId"));
        assertTrue(spec.path("paths").path("/api/incidents/create").path("post").path("responses").has("401"));
        assertTrue(spec.path("paths").path("/api/incidents/create").path("post").path("responses").has("403"));
        assertUnauthenticated(send(request("/actuator/env").GET()));
        assertUnauthenticated(send(request("/api/staff/incidents").GET()));
    }

    @Test
    void prometheusExposesHttpRequestHistogramWithoutAuthentication() throws Exception {
        assertEquals(200, send(request("/actuator/health").GET()).statusCode());

        var metrics = send(request("/actuator/prometheus").GET());

        assertEquals(200, metrics.statusCode());
        assertTrue(metrics.body().contains("http_server_requests_seconds_bucket{"));
    }

    @Test
    @ExtendWith(OutputCaptureExtension.class)
    void authenticationDoesNotLogOrReturnTokensOnFailure(CapturedOutput output) throws Exception {
        String token = token(user(UserRole.CITIZEN));
        String malformed = token + "-invalid";
        assertUnauthenticated(me(malformed));
        assertFalse(output.getAll().contains(token));
        assertFalse(output.getAll().contains(malformed));
    }

    @Test
    void reviewQueueAndActionsRequireOperator() throws Exception {
        assertEquals(401, send(request("/api/operator/reviews").GET()).statusCode());
        for (UserRole role : List.of(UserRole.CITIZEN, UserRole.TECHNICIAN, UserRole.ADMINISTRATOR, UserRole.ANALYST)) {
            String jwt = token(user(role));
            assertEquals(403, send(request("/api/operator/reviews").header("Authorization", "Bearer " + jwt).GET()).statusCode());
            assertEquals(403, send(request("/api/operator/reviews/" + UUID.randomUUID() + "/validate")
                    .header("Authorization", "Bearer " + jwt).POST(HttpRequest.BodyPublishers.noBody())).statusCode());
        }
        String operator = token(user(UserRole.OPERATOR));
        assertEquals(200, send(request("/api/operator/reviews").header("Authorization", "Bearer " + operator).GET()).statusCode());
    }

    @Test
    void operatorReviewsReportedIncidentAndCanEditAfterValidation() throws Exception {
        String citizen = token(user(UserRole.CITIZEN));
        String operator = token(user(UserRole.OPERATOR));
        var created = send(request("/api/incidents/create").header("Authorization", "Bearer " + citizen)
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(
                    "{\"title\":\"Farola\",\"description\":\"Apagada\",\"category\":\"STREET_LIGHTING\",\"latitude\":36.7,\"longitude\":-4.4}")));
        assertEquals(201, created.statusCode());
        String id = json.readTree(created.body()).path("id").asString();
        String root = "/api/operator/reviews/" + id;
        var emptyReason = send(request(root + "/reject").header("Authorization", "Bearer " + operator)
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString("{\"reason\":\"  \"}")));
        assertEquals(400, emptyReason.statusCode());
        var info = send(request(root + "/request-information").header("Authorization", "Bearer " + operator)
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString("{\"reason\":\"Foto necesaria\"}")));
        assertEquals(200, info.statusCode());
        assertEquals("REPORTED", incidents.findById(UUID.fromString(id)).orElseThrow().getStatus().name());
        assertEquals(409, post(root + "/validate", operator, null).statusCode());
        String pendingId = json.readTree(getAs("/api/incidents/" + id + "/information-request", operator).body()).path("id").asString();
        assertEquals(200, post(root + "/information-request/" + pendingId + "/cancel", operator, "{\"reason\":\"Ya no es necesaria\"}").statusCode());
        var validation = send(request(root + "/validate").header("Authorization", "Bearer " + operator)
                .POST(HttpRequest.BodyPublishers.noBody()));
        assertEquals(200, validation.statusCode());
        var edit = send(request(root + "/edit").header("Authorization", "Bearer " + operator)
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(
                    "{\"category\":\"TRAFFIC\",\"priority\":\"HIGH\",\"latitude\":36.7,\"longitude\":-4.4}")));
        assertEquals(200, edit.statusCode());
        var detail = send(request("/api/incidents/" + id).header("Authorization", "Bearer " + citizen).GET());
        assertEquals(200, detail.statusCode());
        assertTrue(detail.body().contains("Foto necesaria"));
        assertEquals("VALIDATED", incidents.findById(UUID.fromString(id)).orElseThrow().getStatus().name());
    }

    @Test
    void operatorEditsAreAttributedAndVisibleInIncidentHistory() throws Exception {
        UserEntity citizen = user(UserRole.CITIZEN);
        UserEntity operator = user(UserRole.OPERATOR);
        String citizenToken = token(citizen);
        String operatorToken = token(operator);
        var created = send(request("/api/incidents/create").header("Authorization", "Bearer " + citizenToken)
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(
                    "{\"title\":\"Farola\",\"description\":\"Apagada\",\"category\":\"STREET_LIGHTING\",\"latitude\":36.7,\"longitude\":-4.4}")));
        assertEquals(201, created.statusCode());
        String id = json.readTree(created.body()).path("id").asString();
        String editPath = "/api/operator/reviews/" + id + "/edit";
        String editBody = "{\"category\":\"TRAFFIC\",\"priority\":\"HIGH\",\"latitude\":36.71,\"longitude\":-4.4}";
        var forbidden = send(request(editPath).header("Authorization", "Bearer " + citizenToken)
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(editBody)));
        assertEquals(403, forbidden.statusCode());
        var edited = send(request(editPath).header("Authorization", "Bearer " + operatorToken)
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(editBody)));
        assertEquals(200, edited.statusCode());
        // Repeating exactly the same edit should not add a misleading history entry.
        assertEquals(200, send(request(editPath).header("Authorization", "Bearer " + operatorToken)
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(editBody))).statusCode());
        var detail = send(request("/api/incidents/" + id).header("Authorization", "Bearer " + operatorToken).GET());
        assertEquals(200, detail.statusCode());
        var entries = json.readTree(detail.body()).path("history");
        assertEquals(1, entries.size());
        var entry = entries.get(0);
        assertEquals("INCIDENT_EDITED", entry.path("action").asString());
        assertEquals(operator.getId().toString(), entry.path("actorId").asString());
        assertEquals(operator.getName(), entry.path("actorName").asString());
        assertEquals("REPORTED", entry.path("previousStatus").asString());
        assertEquals("REPORTED", entry.path("status").asString());
        assertTrue(entry.path("reason").asString().contains("categoría"));
        assertTrue(entry.path("reason").asString().contains("prioridad"));
        assertTrue(entry.path("reason").asString().contains("ubicación"));
        assertFalse(entry.path("changedAt").asString().isBlank());
        var citizenDetail = send(request("/api/incidents/" + id).header("Authorization", "Bearer " + citizenToken).GET());
        assertTrue(json.readTree(citizenDetail.body()).path("history").get(0).path("actorName").isNull());
    }


    private static final String URBAN_SERVICES = "e8000000-0000-4000-8000-000000000001";
    private static final String MOBILITY = "e8000000-0000-4000-8000-000000000002";
    private static final String LIGHTING_TEAM = "e8100000-0000-4000-8000-000000000001";
    private static final String FIRST_TECHNICIAN = "f5300000-0000-4000-8000-000000000005";
    private static final String SECOND_TECHNICIAN = "f5300000-0000-4000-8000-000000000006";
    private static final String OUTSIDE_TECHNICIAN = "e8200000-0000-4000-8000-000000000004";
    private static final String ASSIGNMENTS = "/api/operator/assignments/";

    @Test
    void techniciansClaimAndStartTeamWorkWithExclusiveAcceptance() throws Exception {
        String citizen = token(user(UserRole.CITIZEN));
        String operator = token(user(UserRole.OPERATOR));
        String first = technicianToken(FIRST_TECHNICIAN);
        String second = technicianToken(SECOND_TECHNICIAN);
        String outside = technicianToken(OUTSIDE_TECHNICIAN);
        String incident = reportForAssignment(citizen);
        assignValidated(incident, operator, Map.of("departmentId", URBAN_SERVICES, "teamId", LIGHTING_TEAM));
        UUID assignment = jdbc.queryForObject("SELECT \"id\" FROM \"Assignment\" WHERE \"incidentId\" = ?",
                UUID.class, UUID.fromString(incident));
        String path = "/api/technician/assignments/" + assignment;
        assertTrue(getAs("/api/technician/assignments", first).body().contains(assignment.toString()));
        assertFalse(getAs("/api/technician/assignments", outside).body().contains(assignment.toString()));
        assertEquals(403, getAs("/api/technician/assignments", citizen).statusCode());
        assertEquals(403, post(path + "/accept", citizen, null).statusCode());
        assertEquals(404, post(path + "/accept", outside, null).statusCode());
        assertEquals(409, post(path + "/start", first, null).statusCode());
        var one = java.util.concurrent.CompletableFuture.supplyAsync(() -> uncheckedPost(path + "/accept", first));
        var two = java.util.concurrent.CompletableFuture.supplyAsync(() -> uncheckedPost(path + "/accept", second));
        int firstResult = one.get();
        int secondResult = two.get();
        assertEquals(List.of(204, 409), java.util.stream.Stream.of(firstResult, secondResult).sorted().toList());
        String winner = firstResult == 204 ? first : second;
        String loser = firstResult == 204 ? second : first;
        assertTrue(getAs("/api/technician/assignments", winner).body().contains(assignment.toString()));
        assertFalse(getAs("/api/technician/assignments", loser).body().contains(assignment.toString()));
        assertEquals(404, post(path + "/start", loser, null).statusCode());
        assertEquals(204, post(path + "/start", winner, null).statusCode());
        var detail = json.readTree(getAs("/api/incidents/" + incident, operator).body());
        assertEquals("IN_PROGRESS", detail.path("status").asString());
        assertEquals("ASSIGNMENT_ACCEPTED", detail.path("history").get(2).path("action").asString());
        assertEquals("WORK_STARTED", detail.path("history").get(3).path("action").asString());
    }

    @Test
    void rejectingPendingAssignmentRestoresValidatedAndRecordsReason() throws Exception {
        String citizen = token(user(UserRole.CITIZEN));
        String operator = token(user(UserRole.OPERATOR));
        String technician = technicianToken(FIRST_TECHNICIAN);
        String incident = reportForAssignment(citizen);
        assignValidated(incident, operator, Map.of("departmentId", URBAN_SERVICES, "technicianId", FIRST_TECHNICIAN));
        UUID assignment = jdbc.queryForObject("SELECT \"id\" FROM \"Assignment\" WHERE \"incidentId\" = ?",
                UUID.class, UUID.fromString(incident));
        String path = "/api/technician/assignments/" + assignment + "/reject";
        assertEquals(400, post(path, technician, "{\"reason\":\" \"}").statusCode());
        assertEquals(204, post(path, technician, "{\"reason\":\"No disponible\"}").statusCode());
        assertEquals(409, post(path, technician, "{\"reason\":\"No disponible\"}").statusCode());
        var detail = json.readTree(getAs("/api/incidents/" + incident, operator).body());
        assertEquals("VALIDATED", detail.path("status").asString());
        assertEquals("ASSIGNMENT_REJECTED", detail.path("history").get(2).path("action").asString());
        var citizenDetail = json.readTree(getAs("/api/incidents/" + incident, citizen).body());
        assertTrue(citizenDetail.path("history").get(2).path("reason").isNull());
        assertTrue(citizenDetail.path("history").get(2).path("actorId").isNull());
    }

    @Test
    void resolutionCanBeReopenedResolvedAgainAndClosedWithoutLosingHistory() throws Exception {
        String citizen = token(user(UserRole.CITIZEN));
        String operator = token(user(UserRole.OPERATOR));
        String technician = technicianToken(FIRST_TECHNICIAN);
        String other = technicianToken(SECOND_TECHNICIAN);
        String incident = reportForAssignment(citizen);
        Map<String, String> destination = Map.of("departmentId", URBAN_SERVICES, "technicianId", FIRST_TECHNICIAN);
        assignValidated(incident, operator, destination);
        UUID first = jdbc.queryForObject("SELECT \"id\" FROM \"Assignment\" WHERE \"incidentId\" = ?", UUID.class, UUID.fromString(incident));
        String path = "/api/technician/assignments/" + first;
        String verify = "/api/operator/incidents/" + incident;
        assertEquals(409, post(verify + "/close", operator, null).statusCode());
        assertEquals(204, post(path + "/accept", technician, null).statusCode());
        assertEquals(409, post(path + "/resolve", technician, "{\"description\":\"Reparado\"}").statusCode());
        assertEquals(204, post(path + "/start", technician, null).statusCode());
        assertEquals(404, post(path + "/resolve", other, "{\"description\":\"No autorizado\"}").statusCode());
        assertEquals(400, post(path + "/resolve", technician, "{\"description\":\" \"}").statusCode());
        assertEquals(204, post(path + "/resolve", technician, "{\"description\":\"Primera intervención\"}").statusCode());
        assertEquals(403, getAs(verify + "/resolutions", citizen).statusCode());
        assertEquals(403, post(verify + "/close", technician, null).statusCode());
        assertEquals(400, post(verify + "/reopen", operator, "{\"reason\":\" \"}").statusCode());
        assertEquals(204, post(verify + "/reopen", operator, "{\"reason\":\"El fallo persiste\"}").statusCode());
        assertEquals(204, post(ASSIGNMENTS + incident, operator, json.writeValueAsString(destination)).statusCode());
        var ids = jdbc.queryForList("SELECT \"id\" FROM \"Assignment\" WHERE \"incidentId\" = ? AND \"id\" <> ?", UUID.class, UUID.fromString(incident), first);
        assertEquals(1, ids.size());
        String next = "/api/technician/assignments/" + ids.get(0);
        assertEquals(204, post(next + "/accept", technician, null).statusCode());
        assertEquals(204, post(next + "/start", technician, null).statusCode());
        assertEquals(204, post(next + "/resolve", technician, "{\"description\":\"Segunda intervención\"}").statusCode());
        var resolutions = json.readTree(getAs(verify + "/resolutions", operator).body());
        assertEquals(2, resolutions.size());
        assertEquals("Primera intervención", resolutions.get(0).path("description").asString());
        assertEquals("Segunda intervención", resolutions.get(1).path("description").asString());
        assertEquals(204, post(verify + "/close", operator, null).statusCode());
        assertEquals(409, post(verify + "/reopen", operator, "{\"reason\":\"Otra vez\"}").statusCode());
        assertEquals("CLOSED", json.readTree(getAs("/api/incidents/" + incident, operator).body()).path("status").asString());
    }

    @Test
    void reassignmentAndWithdrawalPreserveWorkAndRevokeOldTechnicianWrites() throws Exception {
        String citizen = token(user(UserRole.CITIZEN));
        String operator = token(user(UserRole.OPERATOR));
        String first = technicianToken(FIRST_TECHNICIAN);
        String second = technicianToken(SECOND_TECHNICIAN);
        String incident = reportForAssignment(citizen);
        assignValidated(incident, operator, Map.of("departmentId", URBAN_SERVICES, "technicianId", FIRST_TECHNICIAN));
        UUID oldId = jdbc.queryForObject("SELECT \"id\" FROM \"Assignment\" WHERE \"incidentId\" = ?", UUID.class, UUID.fromString(incident));
        String oldPath = "/api/technician/assignments/" + oldId;
        String operatorPath = ASSIGNMENTS + incident;
        assertEquals(204, post(oldPath + "/accept", first, null).statusCode());
        assertEquals(204, post(oldPath + "/start", first, null).statusCode());
        assertEquals(403, post(operatorPath + "/reassign", citizen, "{}").statusCode());
        assertEquals(400, post(operatorPath + "/reassign", operator, json.writeValueAsString(Map.of("departmentId", URBAN_SERVICES))).statusCode());
        assertEquals("IN_PROGRESS", jdbc.queryForObject("SELECT \"status\"::text FROM \"Assignment\" WHERE \"id\" = ?", String.class, oldId));
        assertEquals(204, post(operatorPath + "/reassign", operator, json.writeValueAsString(Map.of("departmentId", URBAN_SERVICES, "technicianId", SECOND_TECHNICIAN))).statusCode());
        assertEquals("CANCELLED", jdbc.queryForObject("SELECT \"status\"::text FROM \"Assignment\" WHERE \"id\" = ?", String.class, oldId));
        assertEquals(409, post(oldPath + "/resolve", first, "{\"description\":\"No permitido\"}").statusCode());
        String comments = "/api/incidents/" + incident + "/comments";
        assertEquals(404, post(comments, first, "{\"body\":\"No permitido\"}").statusCode());
        assertEquals(201, post(comments, second, "{\"body\":\"Aceptado para revisión\"}").statusCode());
        String staleWithdrawal = json.writeValueAsString(Map.of("assignmentId", oldId, "reason", "Sin recursos"));
        assertEquals(409, post(operatorPath + "/withdraw", operator, staleWithdrawal).statusCode());
        var current = json.readTree(getAs("/api/incidents/" + incident, operator).body());
        assertEquals("ASSIGNED", current.path("status").asString());
        String currentAssignment = current.path("history").get(current.path("history").size() - 1).path("assignment").path("id").asString();
        String withdrawal = json.writeValueAsString(Map.of("assignmentId", currentAssignment, "reason", "Sin recursos"));
        assertEquals(204, post(operatorPath + "/withdraw", operator, withdrawal).statusCode());
        assertEquals("VALIDATED", json.readTree(getAs("/api/incidents/" + incident, operator).body()).path("status").asString());
        assertEquals(404, post(comments, second, "{\"body\":\"No permitido\"}").statusCode());
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM \"Assignment\" WHERE \"incidentId\" = ? AND \"status\" = 'CANCELLED'", Integer.class, UUID.fromString(incident)));
        assertEquals(409, post(operatorPath + "/withdraw", operator, withdrawal).statusCode());
    }

    @Test
    void ownerCanRespondOnceToPendingInformationRequest() throws Exception {
        String owner = token(user(UserRole.CITIZEN));
        String stranger = token(user(UserRole.CITIZEN));
        String operator = token(user(UserRole.OPERATOR));
        String incident = reportForAssignment(owner);
        String requestPath = "/api/incidents/" + incident + "/information-request";
        String reviewPath = "/api/operator/reviews/" + incident + "/request-information";
        assertEquals(204, getAs(requestPath, owner).statusCode());
        assertEquals(200, post(reviewPath, operator, "{\"reason\":\"Indica la entrada\"}").statusCode());
        assertEquals(409, post(reviewPath, operator, "{\"reason\":\"Otra solicitud\"}").statusCode());
        var first = json.readTree(getAs(requestPath, owner).body());
        assertEquals("Indica la entrada", first.path("reason").asString());
        String firstId = first.path("id").asString();
        String firstResponse = json.writeValueAsString(Map.of("requestId", firstId, "response", "Puerta norte"));
        assertEquals(404, getAs(requestPath, stranger).statusCode());
        assertEquals(404, post(requestPath + "/response", stranger, firstResponse).statusCode());
        assertEquals(403, post(requestPath + "/response", operator, firstResponse).statusCode());
        String blank = json.writeValueAsString(Map.of("requestId", firstId, "response", " "));
        assertEquals(400, post(requestPath + "/response", owner, blank).statusCode());
        assertEquals(204, post(requestPath + "/response", owner, firstResponse).statusCode());
        assertEquals(409, post(requestPath + "/response", owner, firstResponse).statusCode());
        assertEquals(204, getAs(requestPath, operator).statusCode());
        assertEquals(200, post(reviewPath, operator, "{\"reason\":\"Indica el piso\"}").statusCode());
        var second = json.readTree(getAs(requestPath, owner).body());
        String secondId = second.path("id").asString();
        assertNotEquals(firstId, secondId);
        assertEquals(409, post(requestPath + "/response", owner, firstResponse).statusCode());
        assertEquals(secondId, json.readTree(getAs(requestPath, owner).body()).path("id").asString());
        assertEquals(400, post(requestPath + "/response", owner, "{\"response\":\"Segundo piso\"}").statusCode());
        String secondResponse = json.writeValueAsString(Map.of("requestId", secondId, "response", "Segundo piso"));
        assertEquals(204, post(requestPath + "/response", owner, secondResponse).statusCode());
        var detail = json.readTree(getAs("/api/incidents/" + incident, operator).body());
        assertEquals("REPORTED", detail.path("status").asString());
        assertEquals("INFORMATION_PROVIDED", detail.path("history").get(1).path("action").asString());
        assertEquals("Puerta norte", detail.path("history").get(1).path("reason").asString());
        assertEquals(200, post("/api/operator/reviews/" + incident + "/validate", operator, null).statusCode());
    }

    @Test
    void pendingInformationMustBeAnsweredOrCancelledBeforeReview() throws Exception {
        String owner = token(user(UserRole.CITIZEN));
        String stranger = token(user(UserRole.CITIZEN));
        String operator = token(user(UserRole.OPERATOR));
        String incident = reportForAssignment(owner);
        String requestPath = "/api/incidents/" + incident + "/information-request";
        String review = "/api/operator/reviews/" + incident;
        assertEquals(200, post(review + "/request-information", operator, "{\"reason\":\"Primera\"}").statusCode());
        String first = json.readTree(getAs(requestPath, owner).body()).path("id").asString();
        assertEquals(409, post(review + "/validate", operator, null).statusCode());
        assertEquals(409, post(review + "/reject", operator, "{\"reason\":\"No procede\"}").statusCode());
        String cancelPath = review + "/information-request/" + first + "/cancel";
        assertEquals(403, post(cancelPath, stranger, "{\"reason\":\"No hace falta\"}").statusCode());
        assertEquals(400, post(cancelPath, operator, "{\"reason\":\"  \"}").statusCode());
        assertEquals(200, post(cancelPath, operator, "{\"reason\":\"Ya no hace falta\"}").statusCode());
        assertEquals(409, post(cancelPath, operator, "{\"reason\":\"Otra vez\"}").statusCode());
        assertEquals(204, getAs(requestPath, owner).statusCode());
        assertEquals(200, post(review + "/request-information", operator, "{\"reason\":\"Segunda\"}").statusCode());
        String second = json.readTree(getAs(requestPath, owner).body()).path("id").asString();
        assertNotEquals(first, second);
        assertEquals(409, post(requestPath + "/response", owner, json.writeValueAsString(Map.of("requestId", first, "response", "Respuesta antigua"))).statusCode());
        assertEquals(second, json.readTree(getAs(requestPath, owner).body()).path("id").asString());
        assertEquals(409, post(cancelPath, operator, "{\"reason\":\"No cancelar la nueva\"}").statusCode());
        assertEquals(200, post(review + "/information-request/" + second + "/cancel", operator, "{\"reason\":\"Continuar\"}").statusCode());
        assertEquals(200, post(review + "/validate", operator, null).statusCode());
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM \"IncidentInformationRequest\" WHERE \"incidentId\" = ? AND \"cancelledAt\" IS NOT NULL AND \"cancellationReason\" IS NOT NULL", Integer.class, UUID.fromString(incident)));
    }

    @Test
    void unifiedActivityExposesOnlyAuthorizedEventsAndDoesNotDuplicateResolution() throws Exception {
        String citizen = token(user(UserRole.CITIZEN));
        String stranger = token(user(UserRole.CITIZEN));
        String operator = token(user(UserRole.OPERATOR));
        String technician = technicianToken(FIRST_TECHNICIAN);
        String incident = reportForAssignment(citizen);
        assignValidated(incident, operator, Map.of("departmentId", URBAN_SERVICES, "technicianId", FIRST_TECHNICIAN));
        UUID assignment = jdbc.queryForObject("SELECT \"id\" FROM \"Assignment\" WHERE \"incidentId\" = ?", UUID.class, UUID.fromString(incident));
        String work = "/api/technician/assignments/" + assignment;
        assertEquals(201, post("/api/incidents/" + incident + "/comments", operator, "{\"body\":\"Nota privada\"}").statusCode());
        assertEquals(204, post(work + "/accept", technician, null).statusCode());
        assertEquals(204, post(work + "/start", technician, null).statusCode());
        assertEquals(204, post(work + "/resolve", technician, "{\"description\":\"Reparación privada\"}").statusCode());
        String activityPath = "/api/incidents/" + incident + "/activity";
        var staff = json.readTree(getAs(activityPath, operator).body());
        var owner = json.readTree(getAs(activityPath, citizen).body());
        assertEquals(404, getAs(activityPath, stranger).statusCode());
        assertEquals(1, countActivity(staff, "INCIDENT_REPORTED"));
        assertEquals(1, countActivity(staff, "COMMENT_ADDED"));
        assertEquals(1, countActivity(staff, "INCIDENT_RESOLVED"));
        assertTrue(staff.toString().contains("Reparación privada"));
        assertFalse(owner.toString().contains("Nota privada"));
        assertFalse(owner.toString().contains("Reparación privada"));
        assertFalse(owner.toString().contains("ASSIGNMENT_ACCEPTED"));
        for (var event : staff) {
            assertFalse(event.path("id").asString().isBlank());
        }
        for (int i = 1; i < staff.size(); i++) {
            assertTrue(staff.get(i - 1).path("occurredAt").asString().compareTo(staff.get(i).path("occurredAt").asString()) <= 0);
        }
        assertFalse(getAs(activityPath, technician).body().contains("Nota privada"));
    }

    private int countActivity(tools.jackson.databind.JsonNode activity, String type) {
        int count = 0;
        for (var event : activity) if (type.equals(event.path("type").asString())) count++;
        return count;
    }

    private int uncheckedPost(String path, String token) {
        try {
            return post(path, token, null).statusCode();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    @Test
    void groupAssignmentsReachAllTeamMembersAndAppearInTheirWorkload() throws Exception {
        String citizen = token(user(UserRole.CITIZEN));
        UserEntity operator = user(UserRole.OPERATOR);
        String operatorToken = token(operator);
        String first = technicianToken(FIRST_TECHNICIAN);
        String second = technicianToken(SECOND_TECHNICIAN);
        String outside = technicianToken(OUTSIDE_TECHNICIAN);

        var before = assignmentCatalog(operatorToken);
        assertEquals(URBAN_SERVICES, option(before, LIGHTING_TEAM).path("departmentId").asString());
        assertEquals(MOBILITY, option(before, OUTSIDE_TECHNICIAN).path("departmentId").asString());
        assertTrue(option(before, operator.getId().toString()).isMissingNode());

        String teamIncident = reportForAssignment(citizen);
        assignValidated(teamIncident, operatorToken, Map.of("departmentId", URBAN_SERVICES, "teamId", LIGHTING_TEAM));
        String individualIncident = reportForAssignment(citizen);
        assignValidated(individualIncident, operatorToken,
                Map.of("departmentId", URBAN_SERVICES, "technicianId", FIRST_TECHNICIAN));

        var detail = getAs("/api/incidents/" + teamIncident, operatorToken);
        assertEquals(200, detail.statusCode());
        var incident = json.readTree(detail.body());
        assertEquals("ASSIGNED", incident.path("status").asString());
        var history = incident.path("history");
        assertEquals(2, history.size());
        var event = history.get(1);
        assertEquals("VALIDATED", event.path("previousStatus").asString());
        assertEquals("ASSIGNED", event.path("status").asString());
        assertEquals(operator.getId().toString(), event.path("actorId").asString());
        assertFalse(event.path("changedAt").asString().isBlank());
        assertEquals("Alumbrado", event.path("assignment").path("team").asString());
        assertEquals("Servicios urbanos", event.path("assignment").path("department").asString());

        for (String member : List.of(first, second)) {
            assertEquals(200, getAs("/api/incidents/" + teamIncident, member).statusCode());
            assertVisible("/api/incidents?size=100", member, teamIncident, true);
            assertVisible("/api/incidents/public", member, teamIncident, true);
            assertVisible("/api/incidents/map-members?west=-4.5&south=36.6&east=-4.3&north=36.8", member, teamIncident, true);
        }
        assertEquals(404, getAs("/api/incidents/" + teamIncident, outside).statusCode());
        assertVisible("/api/incidents?size=100", outside, teamIncident, false);
        assertEquals(200, getAs("/api/incidents/" + individualIncident, first).statusCode());
        assertEquals(404, getAs("/api/incidents/" + individualIncident, second).statusCode());

        var after = assignmentCatalog(operatorToken);
        assertEquals(workload(before, LIGHTING_TEAM) + 2, workload(after, LIGHTING_TEAM));
        assertEquals(workload(before, FIRST_TECHNICIAN) + 2, workload(after, FIRST_TECHNICIAN));
        assertEquals(workload(before, SECOND_TECHNICIAN) + 1, workload(after, SECOND_TECHNICIAN));
        assertEquals(workload(before, OUTSIDE_TECHNICIAN), workload(after, OUTSIDE_TECHNICIAN));

        var finished = incidents.findById(UUID.fromString(teamIncident)).orElseThrow();
        finished.setStatus(com.leftjoiner.urbanpulse.urbanpulse.entity.enums.IncidentStatus.RESOLVED);
        incidents.saveAndFlush(finished);
        var filtered = assignmentCatalog(operatorToken);
        assertEquals(workload(after, LIGHTING_TEAM) - 1, workload(filtered, LIGHTING_TEAM));
        assertEquals(workload(after, SECOND_TECHNICIAN) - 1, workload(filtered, SECOND_TECHNICIAN));
        assertEquals(200, getAs("/api/incidents/" + teamIncident, second).statusCode());
    }

    @Test
    void assignmentRejectsUnauthorizedActorsInvalidStatesAndDestinations() throws Exception {
        UserEntity citizen = user(UserRole.CITIZEN);
        String citizenToken = token(citizen);
        String operator = token(user(UserRole.OPERATOR));
        UserEntity unavailable = user(UserRole.TECHNICIAN);
        unavailable.setActive(false);
        unavailable.setTeam(users.findById(UUID.fromString(FIRST_TECHNICIAN)).orElseThrow().getTeam());
        users.saveAndFlush(unavailable);

        String id = reportForAssignment(citizenToken);
        String path = ASSIGNMENTS + id;
        String destination = json.writeValueAsString(Map.of("departmentId", URBAN_SERVICES, "teamId", LIGHTING_TEAM));
        assertEquals(403, getAs(ASSIGNMENTS + "catalog", citizenToken).statusCode());
        assertEquals(403, post(path, citizenToken, destination).statusCode());
        assertUnauthenticated(send(request(path).header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(destination))));
        assertEquals(409, post(path, operator, destination).statusCode());
        assertEquals(404, post(ASSIGNMENTS + UUID.randomUUID(), operator, destination).statusCode());
        assertEquals(200, post("/api/operator/reviews/" + id + "/validate", operator, null).statusCode());

        for (Map<String, String> invalid : List.of(
                Map.of("departmentId", URBAN_SERVICES),
                Map.of("departmentId", MOBILITY, "teamId", LIGHTING_TEAM),
                Map.of("departmentId", MOBILITY, "technicianId", FIRST_TECHNICIAN),
                Map.of("departmentId", URBAN_SERVICES, "teamId", LIGHTING_TEAM, "technicianId", FIRST_TECHNICIAN),
                Map.of("departmentId", URBAN_SERVICES, "technicianId", citizen.getId().toString()),
                Map.of("departmentId", URBAN_SERVICES, "technicianId", unavailable.getId().toString()))) {
            var response = post(path, operator, json.writeValueAsString(invalid));
            assertEquals(400, response.statusCode());
            assertEquals("INVALID_ASSIGNMENT_DESTINATION", json.readTree(response.body()).path("code").asString());
        }
        var detail = getAs("/api/incidents/" + id, operator);
        assertEquals(200, detail.statusCode());
        var incident = json.readTree(detail.body());
        assertEquals("VALIDATED", incident.path("status").asString());
        assertEquals(1, incident.path("history").size());
    }

    private String technicianToken(String id) {
        return jwtService.issue(UUID.fromString(id), UserRole.TECHNICIAN);
    }

    private void assignValidated(String id, String operator, Map<String, String> destination) throws Exception {
        assertEquals(200, post("/api/operator/reviews/" + id + "/validate", operator, null).statusCode());
        String body = json.writeValueAsString(destination);
        assertEquals(204, post(ASSIGNMENTS + id, operator, body).statusCode());
        assertEquals(409, post(ASSIGNMENTS + id, operator, body).statusCode());
    }

    private void assertVisible(String path, String technician, String incidentId, boolean visible) throws Exception {
        var response = getAs(path, technician);
        assertEquals(200, response.statusCode());
        assertEquals(visible, response.body().contains(incidentId));
    }

    private tools.jackson.databind.JsonNode assignmentCatalog(String operator) throws Exception {
        var response = getAs(ASSIGNMENTS + "catalog", operator);
        assertEquals(200, response.statusCode());
        return json.readTree(response.body());
    }

    private static tools.jackson.databind.JsonNode option(tools.jackson.databind.JsonNode options, String id) {
        for (var option : options) {
            if (id.equals(option.path("id").asString())) return option;
        }
        return options.path(id);
    }

    private static long workload(tools.jackson.databind.JsonNode catalog, String id) {
        return option(catalog, id).path("assignedCount").asLong();
    }

    private HttpResponse<String> getAs(String path, String token) throws Exception {
        return send(request(path).header("Authorization", "Bearer " + token).GET());
    }

    private String reportForAssignment(String token) throws Exception {
        var result = post("/api/incidents/create", token,
                "{\"title\":\"Farola\",\"description\":\"Apagada\",\"category\":\"STREET_LIGHTING\",\"latitude\":36.7,\"longitude\":-4.4}");
        assertEquals(201, result.statusCode());
        return json.readTree(result.body()).path("id").asString();
    }

    private HttpResponse<String> post(String path, String token, String body) throws Exception {
        var builder = request(path).header("Authorization", "Bearer " + token);
        return body == null ? send(builder.POST(HttpRequest.BodyPublishers.noBody()))
                : send(builder.header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body)));
    }

    private UserEntity user(UserRole role) {
        UserEntity user = new UserEntity();
        user.setName("JWT test citizen");
        user.setEmail(UUID.randomUUID() + "@example.com");
        user.setPasswordHash(encoder.encode("test-password"));
        user.setActive(true);
        user.setRole(role);
        return users.saveAndFlush(user);
    }

    private HttpResponse<String> login(UserEntity user) throws Exception {
        return send(request("/api/auth/login").header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(
                        Map.of("email", user.getEmail(), "password", "test-password")))));
    }

    private String token(UserEntity user) throws Exception {
        var response = login(user);
        assertEquals(200, response.statusCode());
        return json.readTree(response.body()).path("accessToken").asString();
    }

    private JwtBuilder claims(UserEntity user) {
        return Jwts.builder().subject(user.getId().toString()).claim("role", user.getRole().name()).issuer("urbanpulse")
                .audience().add("urbanpulse-api").and().issuedAt(Date.from(Instant.now().minusSeconds(10)))
                .expiration(Date.from(Instant.now().plusSeconds(900)));
    }

    private HttpResponse<String> me(String token) throws Exception {
        return send(request("/api/auth/me").header("Authorization", "Bearer " + token).GET());
    }

    private HttpRequest.Builder request(String path) {
        return HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).timeout(Duration.ofSeconds(15));
    }

    private HttpResponse<String> send(HttpRequest.Builder request) throws Exception {
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private void assertUnauthenticated(HttpResponse<String> response) throws Exception {
        assertEquals(401, response.statusCode());
        assertEquals("UNAUTHENTICATED", json.readTree(response.body()).path("code").asString());
        assertEquals("Bearer", response.headers().firstValue("WWW-Authenticate").orElseThrow());
        assertTrue(response.headers().firstValue("content-type").orElse("").startsWith("application/problem+json"));
    }
}
