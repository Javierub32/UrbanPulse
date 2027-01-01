package com.leftjoiner.urbanpulse.atmospheric.repository;

import com.leftjoiner.urbanpulse.atmospheric.entity.AtmosphericReading;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface AtmosphericReadingRepository extends JpaRepository<AtmosphericReading, Long> {
    List<AtmosphericReading> findByRequest_IncidentId(UUID incidentId);
}
