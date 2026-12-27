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
    @Id
    private UUID incidentId;
    private double latitude;
    private double longitude;
    private Instant registeredAt;

    @Enumerated(EnumType.STRING)
    private RequestStatus status = RequestStatus.PENDING;

    public AtmosphericRequest(UUID incidentId, double latitude, double longitude, Instant registeredAt) {
        this.incidentId = incidentId;
        this.latitude = latitude;
        this.longitude = longitude;
        this.registeredAt = registeredAt;
    }
}
