package com.leftjoiner.urbanpulse.atmospheric;

import com.leftjoiner.urbanpulse.atmospheric.controller.AtmosphericDataController;
import com.leftjoiner.urbanpulse.atmospheric.entity.*;
import com.leftjoiner.urbanpulse.atmospheric.integration.IncidentAccessClient;
import com.leftjoiner.urbanpulse.atmospheric.mapper.AtmosphericDataMapper;
import com.leftjoiner.urbanpulse.atmospheric.repository.AtmosphericReadingRepository;
import com.leftjoiner.urbanpulse.atmospheric.repository.AtmosphericRequestRepository;
import com.leftjoiner.urbanpulse.atmospheric.service.AtmosphericDataService;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.io.IOException;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(controllers = AtmosphericDataController.class, properties =
        "ATMOSPHERIC_CORS_ALLOWED_ORIGINS=http://localhost:8081,http://localhost:8082")
@Import({IncidentAccessClient.class, AtmosphericDataService.class, AtmosphericDataMapper.class})
class AtmosphericDataControllerTest {
    private static final UUID ID = UUID.randomUUID();
    private static final String URL = "/api/atmospheric-data/incidents/" + ID;
    private static HttpServer incidents;

    @Autowired MockMvc mvc;

    @ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"http://localhost:8081", "http://localhost:8082"})
    void allowsExpoPreflightButStillRequiresAuthentication(String origin) throws Exception {
        mvc.perform(options(URL).header("Origin", origin)
                        .header("Access-Control-Request-Method", "GET")
                        .header("Access-Control-Request-Headers", "Authorization"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", origin))
                .andExpect(header().string("Access-Control-Allow-Headers", "Authorization"));
        mvc.perform(get(URL).header("Origin", origin))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string("Access-Control-Allow-Origin", origin));
    }

    @ParameterizedTest
    @CsvSource({"https://other.invalid,GET", "http://localhost:8082,POST"})
    void rejectsUnapprovedCorsRequests(String origin, String method) throws Exception {
        mvc.perform(options(URL).header("Origin", origin).header("Access-Control-Request-Method", method))
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
    }
    @MockitoBean AtmosphericRequestRepository requests;
    @MockitoBean AtmosphericReadingRepository readings;

    @BeforeAll
    static void startIncidents() throws IOException {
        incidents = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        incidents.createContext("/api/incidents/" + ID, exchange -> {
            try (exchange) {
                String token = exchange.getRequestHeaders().getFirst("Authorization");
                int code = Integer.parseInt(token.substring("Bearer test-".length()));
                exchange.sendResponseHeaders(code, -1);
            }
        });
        incidents.start();
    }

    @DynamicPropertySource
    static void configure(DynamicPropertyRegistry registry) {
        registry.add("incidents.base-url", () -> "http://127.0.0.1:" + incidents.getAddress().getPort());
    }

    @AfterAll
    static void stopIncidents() {
        incidents.stop(0);
    }

    @ParameterizedTest
    @EnumSource(RequestStatus.class)
    void returnsStoredStatusAndOnlyAvailableReadings(RequestStatus state) throws Exception {
        var request = mock(AtmosphericRequest.class);
        when(request.getIncidentId()).thenReturn(ID);
        when(request.getStatus()).thenReturn(state);
        when(requests.findById(ID)).thenReturn(Optional.of(request));
        var hour = Instant.parse("2026-12-15T14:00:00Z");
        var data = switch (state) {
            case COMPLETE -> List.of("precipitation", "pm2_5", "pm10", "nitrogen_dioxide");
            case PARTIAL -> List.of("precipitation");
            default -> List.<String>of();
        };
        when(readings.findByRequest_IncidentId(ID)).thenReturn(data.stream()
                .map(key -> new AtmosphericReading(request, key, new BigDecimal("0.0"),
                        key.equals("precipitation") ? "mm" : "µg/m³", "Open-Meteo", hour, hour, 36, -4))
                .toList());

        var result = mvc.perform(get(URL).header("Authorization", "Bearer test-200"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.incidentId").value(ID.toString()))
                .andExpect(jsonPath("$.status").value(state.name()))
                .andExpect(jsonPath("$.atmosphericData.length()").value(data.size()));
        if (!data.isEmpty()) {
            result.andExpect(jsonPath("$.atmosphericData[0].key").value(data.stream().sorted().findFirst().orElseThrow()))
                    .andExpect(jsonPath("$.atmosphericData[0].value").value("0.0"))
                    .andExpect(jsonPath("$.atmosphericData[0].source").value("Open-Meteo"))
                    .andExpect(jsonPath("$.atmosphericData[0].unit").exists())
                    .andExpect(jsonPath("$.atmosphericData[0].observedAt").value(hour.toString()))
                    .andExpect(jsonPath("$.atmosphericData[0].gridLatitude").doesNotExist());
        }
    }

    @Test
    void rejectsMalformedIdAndMissingToken() throws Exception {
        mvc.perform(get("/api/atmospheric-data/incidents/1-2-3-4-5"))
                .andExpect(status().isBadRequest());
        mvc.perform(get(URL)).andExpect(status().isUnauthorized())
                .andExpect(header().string("WWW-Authenticate", "Bearer"));
        verifyNoInteractions(requests, readings);
    }

    @ParameterizedTest
    @CsvSource({"401,401", "403,403", "404,404", "500,503", "302,503"})
    void requiresSuccessfulAuthorization(int upstream, int expected) throws Exception {
        mvc.perform(get(URL).header("Authorization", "Bearer test-" + upstream))
                .andExpect(status().is(expected))
                .andExpect(jsonPath("$.status").value(expected));
        verifyNoInteractions(requests, readings);
    }

    @Test
    void distinguishesMissingRequestFromStorageFailure() throws Exception {
        when(requests.findById(ID)).thenReturn(Optional.empty())
                .thenThrow(new DataAccessResourceFailureException("private details"));
        mvc.perform(get(URL).header("Authorization", "Bearer test-200")).andExpect(status().isNotFound());
        mvc.perform(get(URL).header("Authorization", "Bearer test-200"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.detail").value("Servicio temporalmente no disponible."));
        verifyNoInteractions(readings);
    }
}
