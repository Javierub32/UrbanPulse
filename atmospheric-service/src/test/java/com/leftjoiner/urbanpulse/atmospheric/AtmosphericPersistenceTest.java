package com.leftjoiner.urbanpulse.atmospheric;

import com.leftjoiner.urbanpulse.atmospheric.entity.*;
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

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@EnabledIfEnvironmentVariable(named = "ATMOSPHERIC_DB_TEST", matches = "true")
@Transactional
class AtmosphericPersistenceTest {
    @Autowired AtmosphericRequestRepository requests;
    @Autowired AtmosphericReadingRepository readings;
    @Autowired EntityManager entityManager;

    @Test
    void savesAndReloadsReadingsByIncident() {
        UUID id = UUID.randomUUID();
        Instant hour = Instant.parse("2026-12-15T14:00:00Z");
        var request = requests.save(new AtmosphericRequest(id, 36.72, -4.42, hour.plusSeconds(900)));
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
