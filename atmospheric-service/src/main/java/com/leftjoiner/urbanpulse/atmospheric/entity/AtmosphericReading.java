package com.leftjoiner.urbanpulse.atmospheric.entity;

import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "atmospheric_reading")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AtmosphericReading {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "incident_id")
    private AtmosphericRequest request;

    private String variable;
    private BigDecimal value;
    private String unit;
    private String source;
    private Instant observedAt;
    private Instant fetchedAt;
    private double gridLatitude;
    private double gridLongitude;

    public void updateMeasurement(BigDecimal value, String unit, Instant fetchedAt,
                                  double gridLatitude, double gridLongitude) {
        this.value = value;
        this.unit = unit;
        this.fetchedAt = fetchedAt;
        this.gridLatitude = gridLatitude;
        this.gridLongitude = gridLongitude;
    }

    public AtmosphericReading(AtmosphericRequest request, String variable, BigDecimal value,
                              String unit, String source, Instant observedAt, Instant fetchedAt,
                              double gridLatitude, double gridLongitude) {
        this.request = request;
        this.variable = variable;
        this.source = source;
        this.observedAt = observedAt;
        updateMeasurement(value, unit, fetchedAt, gridLatitude, gridLongitude);
    }
}
