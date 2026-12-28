package com.leftjoiner.urbanpulse.atmospheric.entity;

import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "atmospheric_request")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AtmosphericRequest {
    public static final int MAX_INCOMPLETE_RESPONSES = 3;
    @Id
    private UUID incidentId;
    private double latitude;
    private double longitude;
    private Instant registeredAt;

    @Enumerated(EnumType.STRING)
    private RequestStatus status = RequestStatus.PENDING;

    private Instant lastAttemptAt;
    private int incompleteResponses;

    public void recordAttempt(Instant at, boolean bothResponded, boolean complete, boolean hasData) {
        lastAttemptAt = at;
        if (bothResponded && !complete) incompleteResponses++;
        if (complete) status = RequestStatus.COMPLETE;
        else if (hasData) status = RequestStatus.PARTIAL;
        else if (incompleteResponses >= MAX_INCOMPLETE_RESPONSES) status = RequestStatus.UNAVAILABLE;
    }

    public AtmosphericRequest(UUID incidentId, double latitude, double longitude, Instant registeredAt) {
        this.incidentId = incidentId;
        this.latitude = latitude;
        this.longitude = longitude;
        this.registeredAt = registeredAt;
    }
}
