package com.leftjoiner.urbanpulse.atmospheric.service;

import com.leftjoiner.urbanpulse.atmospheric.entity.AtmosphericReading;
import com.leftjoiner.urbanpulse.atmospheric.entity.ObservationHour;
import com.leftjoiner.urbanpulse.atmospheric.entity.RequestStatus;
import com.leftjoiner.urbanpulse.atmospheric.integration.openmeteo.OpenMeteoClient;
import com.leftjoiner.urbanpulse.atmospheric.integration.openmeteo.OpenMeteoClient.Observation;
import com.leftjoiner.urbanpulse.atmospheric.repository.AtmosphericReadingRepository;
import com.leftjoiner.urbanpulse.atmospheric.repository.AtmosphericRequestRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class AtmosphericReadingWriter {
    private final AtmosphericRequestRepository requests;
    private final AtmosphericReadingRepository readings;

    @Transactional
    public void store(UUID id, List<Observation> observations, boolean bothResponded) {
        // Serialize writes for this incident only, after both HTTP calls have finished.
        var request = requests.lockByIncidentId(id).orElseThrow();
        if (request.getStatus() == RequestStatus.COMPLETE || request.getStatus() == RequestStatus.UNAVAILABLE) {
            return;
        }
        Instant now = Instant.now();
        Instant hour = ObservationHour.nearest(request.getRegisteredAt());
        var existing = readings.findByRequest_IncidentId(id).stream()
                .filter(row -> hour.equals(row.getObservedAt()))
                .collect(Collectors.toMap(row -> new Key(row.getSource(), row.getVariable()), row -> row));

        for (var item : observations) {
            if (!hour.equals(item.observedAt())) continue;
            var key = new Key(item.source(), item.variable());
            var row = existing.get(key);
            if (row == null) {
                var created = new AtmosphericReading(request, item.variable(), item.value(), item.unit(),
                        item.source(), item.observedAt(), now, item.gridLatitude(), item.gridLongitude());
                existing.put(key, readings.save(created));
            } else {
                row.updateMeasurement(item.value(), item.unit(), now, item.gridLatitude(), item.gridLongitude());
            }
        }
        var variables = existing.keySet().stream().map(Key::variable).collect(Collectors.toSet());
        request.recordAttempt(now, bothResponded, variables.containsAll(OpenMeteoClient.VARIABLES),
                !variables.isEmpty());
    }

    private record Key(String source, String variable) {}
}
