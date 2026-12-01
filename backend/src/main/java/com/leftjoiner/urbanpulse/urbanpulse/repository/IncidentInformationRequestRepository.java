package com.leftjoiner.urbanpulse.urbanpulse.repository;

import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentInformationRequestEntity;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface IncidentInformationRequestRepository extends JpaRepository<IncidentInformationRequestEntity, UUID> {
    Optional<IncidentInformationRequestEntity> findByIncident_IdAndRespondedAtIsNullAndCancelledAtIsNull(UUID incidentId);
}
