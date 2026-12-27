package com.leftjoiner.urbanpulse.atmospheric.repository;

import com.leftjoiner.urbanpulse.atmospheric.entity.AtmosphericRequest;
import com.leftjoiner.urbanpulse.atmospheric.entity.RequestStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface AtmosphericRequestRepository extends JpaRepository<AtmosphericRequest, UUID> {
    List<AtmosphericRequest> findByStatus(RequestStatus status);
}
