package com.leftjoiner.urbanpulse.atmospheric.service;

import com.leftjoiner.urbanpulse.atmospheric.entity.AtmosphericRequest;
import com.leftjoiner.urbanpulse.atmospheric.integration.openmeteo.OpenMeteoClient;
import com.leftjoiner.urbanpulse.atmospheric.integration.openmeteo.OpenMeteoClient.Observation;
import com.leftjoiner.urbanpulse.atmospheric.repository.AtmosphericRequestRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;

@Service
@RequiredArgsConstructor
@Slf4j
public class AtmosphericSyncService {
    private final AtmosphericRequestRepository requests;
    private final OpenMeteoClient client;
    private final AtmosphericReadingWriter writer;

    public void syncBatch(int size) {
        var batch = requests.findWork(AtmosphericRequest.MAX_INCOMPLETE_RESPONSES, Instant.now(),
                PageRequest.of(0, size));
        for (var request : batch) {
            try {
                sync(request);
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                return;
            } catch (RuntimeException ex) {
                log.error("Atmospheric sync failed for incident {}", request.getIncidentId(), ex);
            }
        }
    }

    private void sync(AtmosphericRequest request) throws InterruptedException {
        var data = new ArrayList<Observation>();
        boolean bothResponded = true;
        try {
            data.addAll(client.weather(request.getLatitude(), request.getLongitude(), request.getRegisteredAt()));
        } catch (IOException ex) {
            bothResponded = false;
            logFailure("weather", ex);
        }
        try {
            data.addAll(client.air(request.getLatitude(), request.getLongitude(), request.getRegisteredAt()));
        } catch (IOException ex) {
            bothResponded = false;
            logFailure("air quality", ex);
        }
        writer.store(request.getIncidentId(), data, bothResponded);
    }

    private void logFailure(String product, IOException failure) {
        String type = failure.getClass().getSimpleName();
        String message = failure.getMessage();
        String reason = message == null || message.isBlank() ? type : type + " - " + message;
        log.warn("Open-Meteo {} request failed: {}", product, reason);
    }
}
