package com.leftjoiner.urbanpulse.atmospheric;

import com.leftjoiner.urbanpulse.atmospheric.entity.*;
import com.leftjoiner.urbanpulse.atmospheric.integration.openmeteo.OpenMeteoClient.Observation;
import com.leftjoiner.urbanpulse.atmospheric.service.AtmosphericReadingWriter;
import org.springframework.data.domain.Pageable;
import com.leftjoiner.urbanpulse.atmospheric.repository.AtmosphericReadingRepository;
import com.leftjoiner.urbanpulse.atmospheric.repository.AtmosphericRequestRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(properties = {"atmospheric.sync.enabled=false", "ATMOSPHERIC_DB_CONNECTION_TIMEOUT_MS=3000"})
@EnabledIfEnvironmentVariable(named = "ATMOSPHERIC_DB_TEST", matches = "true")
@Transactional
class AtmosphericPersistenceTest {
    @Test
    void boundsPoolWait(@Autowired com.zaxxer.hikari.HikariDataSource pool) {
        assertThat(pool.getConnectionTimeout()).isEqualTo(3000L);
    }

    @Autowired AtmosphericRequestRepository requests;
    @Autowired AtmosphericReadingRepository readings;
    @Autowired EntityManager entityManager;
    @Autowired AtmosphericReadingWriter writer;

    @Test
    void updatesWithoutDuplicatesAndCompletesAfterRecovery() {
        UUID id = UUID.randomUUID();
        Instant hour = Instant.parse("2026-12-15T14:00:00Z");
        requests.saveAndFlush(new AtmosphericRequest(id, 36, -4, hour.minusSeconds(1800)));
        assertThat(requests.findWork(3, hour.minusSeconds(1), Pageable.unpaged()))
                .extracting(AtmosphericRequest::getIncidentId).doesNotContain(id);
        var first = new Observation("precipitation", BigDecimal.ZERO, "mm", "weather", hour, 36, -4);
        writer.store(id, List.of(first), false);
        writer.store(id, List.of(first), false);
        writer.store(id, List.of(new Observation("precipitation", BigDecimal.ONE, "mm", "weather", hour, 36, -4)), true);
        entityManager.flush();
        entityManager.clear();
        assertThat(readings.findByRequest_IncidentId(id)).singleElement()
                .satisfies(row -> assertThat(row.getValue()).isEqualByComparingTo("1"));
        assertThat(requests.findById(id).orElseThrow().getStatus()).isEqualTo(RequestStatus.PARTIAL);
        assertThat(requests.findWork(3, hour, Pageable.unpaged())).extracting(AtmosphericRequest::getIncidentId).contains(id);
        var air = List.of("pm2_5", "pm10", "nitrogen_dioxide").stream()
                .map(key -> new Observation(key, BigDecimal.TEN, "µg/m³", "air", hour, 36, -4)).toList();
        writer.store(id, air, false);
        entityManager.flush();
        entityManager.clear();
        assertThat(requests.findById(id).orElseThrow().getStatus()).isEqualTo(RequestStatus.COMPLETE);
        assertThat(readings.findByRequest_IncidentId(id)).hasSize(4).allSatisfy(row ->
                assertThat(row.getObservedAt()).isEqualTo(hour));
        assertThat(requests.findWork(3, hour, Pageable.unpaged())).extracting(AtmosphericRequest::getIncidentId).doesNotContain(id);
    }

    @Test
    void firstHalfHourIsEligibleAsSoonAsRegistered() {
        Instant registered = Instant.parse("2026-12-15T15:10:00Z");
        UUID id = UUID.randomUUID();
        requests.saveAndFlush(new AtmosphericRequest(id, 36, -4, registered));
        assertThat(requests.findWork(3, registered.minusSeconds(1), Pageable.unpaged()))
                .extracting(AtmosphericRequest::getIncidentId).doesNotContain(id);
        assertThat(requests.findWork(3, registered, Pageable.unpaged()))
                .extracting(AtmosphericRequest::getIncidentId).contains(id);
    }

    @Test
    void distinguishesOutageFromMissingCoverage() {
        UUID id = UUID.randomUUID();
        requests.saveAndFlush(new AtmosphericRequest(id, 36, -4, Instant.now()));
        writer.store(id, List.of(), false);
        var request = requests.findById(id).orElseThrow();
        assertThat(request.getStatus()).isEqualTo(RequestStatus.PENDING);
        assertThat(request.getIncompleteResponses()).isZero();
        writer.store(id, List.of(), true);
        writer.store(id, List.of(), true);
        assertThat(request.getStatus()).isEqualTo(RequestStatus.PENDING);
        writer.store(id, List.of(), true);
        assertThat(request.getStatus()).isEqualTo(RequestStatus.UNAVAILABLE);
    }

    @Test
    void savesAndReloadsReadingsByIncident() {
        UUID id = UUID.randomUUID();
        Instant hour = Instant.parse("2026-12-15T14:00:00Z");
        var request = requests.save(new AtmosphericRequest(id, 36.72, -4.42, hour.minusSeconds(900)));
        readings.saveAndFlush(new AtmosphericReading(request, "precipitation", new BigDecimal("2.4"),
                "mm", "Open-Meteo", hour, hour.plusSeconds(3600), 36.7, -4.4));
        entityManager.clear();

        assertThat(requests.findByStatus(RequestStatus.PENDING))
                .extracting(AtmosphericRequest::getIncidentId).contains(id);
        assertThat(readings.findByRequest_IncidentId(id)).singleElement().satisfies(reading -> {
            assertThat(reading.getObservedAt()).isEqualTo(hour);
            assertThat(reading.getValue()).isEqualByComparingTo("2.4");
            assertThat(reading.getGridLongitude()).isEqualTo(-4.4);
        });
    }
}
