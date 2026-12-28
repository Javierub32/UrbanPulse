package com.leftjoiner.urbanpulse.atmospheric.dto;

import com.leftjoiner.urbanpulse.atmospheric.entity.RequestStatus;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record AtmosphericDataResponse(
        UUID incidentId,
        RequestStatus status,
        List<Reading> atmosphericData) {

    public record Reading(String key, String value, String unit, String source, Instant observedAt) {}
}
