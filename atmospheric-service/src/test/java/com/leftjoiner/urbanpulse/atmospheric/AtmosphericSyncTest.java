package com.leftjoiner.urbanpulse.atmospheric;

import com.leftjoiner.urbanpulse.atmospheric.entity.AtmosphericRequest;
import com.leftjoiner.urbanpulse.atmospheric.entity.ObservationHour;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import com.leftjoiner.urbanpulse.atmospheric.integration.openmeteo.OpenMeteoClient;
import com.leftjoiner.urbanpulse.atmospheric.repository.AtmosphericRequestRepository;
import com.leftjoiner.urbanpulse.atmospheric.scheduler.AtmosphericScheduler;
import com.leftjoiner.urbanpulse.atmospheric.service.AtmosphericReadingWriter;
import com.leftjoiner.urbanpulse.atmospheric.service.AtmosphericSyncService;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.data.domain.PageRequest;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ConcurrentLinkedQueue;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class AtmosphericSyncTest {
    private static final Instant HOUR = Instant.parse("2026-12-15T14:00:00Z");
    private static final String WEATHER = """
            {"latitude":36.7,"longitude":-4.4,"hourly_units":{"precipitation":"mm"},
              "hourly":{"time":[%d,%d],"precipitation":[0,12]}}
            """.formatted(HOUR.getEpochSecond(), HOUR.plusSeconds(3600).getEpochSecond());
    private final ConcurrentLinkedQueue<String> queries = new ConcurrentLinkedQueue<>();
    private HttpServer server;
    private OpenMeteoClient client;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.start();
        URI base = URI.create("http://127.0.0.1:" + server.getAddress().getPort());
        client = new OpenMeteoClient(JsonMapper.builder().build(), base.resolve("/weather"),
                base.resolve("/air"), Duration.ofSeconds(2), Duration.ofSeconds(4));
    }

    private void respond(String path, int status, String body) {
        server.createContext(path, exchange -> {
            try (exchange) {
                queries.add(exchange.getRequestURI().getQuery());
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(status, bytes.length);
                exchange.getResponseBody().write(bytes);
            }
        });
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @ParameterizedTest
    @CsvSource({"0,0", "1,0", "1799,0", "1800,3600", "3540,3600"})
    void selectsNearestHour(int offset, int expected) {
        assertThat(ObservationHour.nearest(HOUR.plusSeconds(offset))).isEqualTo(HOUR.plusSeconds(expected));
    }

    @Test
    void selectsSameUtcDateAcrossNewYear() throws Exception {
        Instant time = Instant.parse("2026-12-31T23:59:00Z");
        Instant midnight = Instant.parse("2027-01-01T00:00:00Z");
        respond("/weather", 200, """
                {"latitude":36,"longitude":-4,"hourly_units":{"precipitation":"mm"},
                 "hourly":{"time":[%d],"precipitation":[5]}}
                """.formatted(midnight.getEpochSecond()));
        respond("/air", 200, """
                {"latitude":36,"longitude":-4,"hourly_units":{"pm10":"µg/m³"},
                 "hourly":{"time":[%d],"pm10":[8]}}
                """.formatted(midnight.getEpochSecond()));
        assertThat(client.weather(36, -4, time).get(0).observedAt()).isEqualTo(midnight);
        assertThat(client.air(36, -4, time).get(0).observedAt()).isEqualTo(midnight);
        assertThat(queries).hasSize(2).allSatisfy(query ->
                assertThat(query).contains("start_date=2027-01-01", "end_date=2027-01-01"));
    }

    @Test
    void usesIncidentHourAndKeepsZeroAndPartialAirReadings() throws Exception {
        respond("/weather", 200, WEATHER);
        respond("/air", 200, """
                {"latitude":36.7,"longitude":-4.4,"hourly_units":{"pm2_5":"µg/m³","pm10":"µg/m³"},
                 "hourly":{"time":[%d],"pm2_5":[4.5],"pm10":[null],"nitrogen_dioxide":[9]}}
                """.formatted(HOUR.getEpochSecond()));
        var time = HOUR.plusSeconds(600);
        var rain = client.weather(36.72, -4.42, time);
        assertThat(rain).singleElement().satisfies(item -> {
            assertThat(item.value()).isZero();
            assertThat(item.observedAt()).isEqualTo(HOUR);
            assertThat(item.gridLongitude()).isEqualTo(-4.4);
        });
        assertThat(client.air(36.72, -4.42, time)).singleElement().satisfies(item -> {
            assertThat(item.variable()).isEqualTo("pm2_5");
            assertThat(item.observedAt()).isEqualTo(HOUR);
            assertThat(item.source()).contains("CAMS ENSEMBLE");
            assertThat(item.value()).isEqualByComparingTo("4.5");
        });
        assertThat(queries.remove()).contains("start_date=2026-12-15", "end_date=2026-12-15",
                "latitude=36.72", "longitude=-4.42", "timezone=GMT", "timeformat=unixtime");
        assertThat(queries.remove()).contains("domains=cams_europe", "pm2_5,pm10,nitrogen_dioxide");
    }

    @Test
    void neverSubstitutesAnotherHourAndRejectsBrokenJson() throws Exception {
        respond("/weather", 200, WEATHER);
        respond("/air", 200, "{");
        assertThat(client.weather(36, -4, HOUR.minusSeconds(3600))).isEmpty();
        assertThatThrownBy(() -> client.air(36, -4, HOUR)).isInstanceOf(IOException.class);
    }

    @Test
    void springRunsScheduledBatchesAndRespectsDisableSwitch() {
        var sync = mock(AtmosphericSyncService.class);
        var runner = new ApplicationContextRunner()
                .withUserConfiguration(AtmosphericScheduler.class)
                .withBean(AtmosphericSyncService.class, () -> sync)
                .withPropertyValues("atmospheric.sync.batch-size=7", "atmospheric.sync.delay=50ms");
        runner.withPropertyValues("atmospheric.sync.enabled=false").run(context ->
                assertThat(context).doesNotHaveBean(AtmosphericScheduler.class));
        runner.withPropertyValues("atmospheric.sync.enabled=true").run(context -> {
            assertThat(context).hasSingleBean(AtmosphericScheduler.class);
            verify(sync, timeout(3000).atLeast(2)).syncBatch(7);
        });
    }

    @Test
    @ExtendWith(OutputCaptureExtension.class)
    void identifiesFailuresEvenWithoutMessages(CapturedOutput output) throws Exception {
        var requests = mock(AtmosphericRequestRepository.class);
        var provider = mock(OpenMeteoClient.class);
        var id = UUID.randomUUID();
        when(requests.findWork(eq(3), any(Instant.class), eq(PageRequest.of(0, 5))))
                .thenReturn(List.of(new AtmosphericRequest(id, 36, -4, HOUR)));
        when(provider.weather(36, -4, HOUR)).thenThrow(new java.net.ConnectException());
        when(provider.air(36, -4, HOUR)).thenThrow(new java.net.http.HttpTimeoutException("timed out"));
        new AtmosphericSyncService(requests, provider, mock(AtmosphericReadingWriter.class)).syncBatch(5);
        assertThat(output.getAll()).contains("weather request failed: ConnectException",
                "air quality request failed: HttpTimeoutException").doesNotContain("request failed: null");
    }

    @Test
    void schedulerKeepsRainWhenAirFails() {
        respond("/weather", 200, WEATHER);
        respond("/air", 503, "unavailable");
        var requests = mock(AtmosphericRequestRepository.class);
        var writer = mock(AtmosphericReadingWriter.class);
        var id = UUID.randomUUID();
        when(requests.findWork(eq(3), any(Instant.class), eq(PageRequest.of(0, 5))))
                .thenReturn(List.of(new AtmosphericRequest(id, 36, -4, HOUR)));
        new AtmosphericScheduler(new AtmosphericSyncService(requests, client, writer), 5).run();
        verify(writer).store(eq(id), argThat(data -> data.size() == 1
                && data.get(0).variable().equals("precipitation")), eq(false));
    }
}
