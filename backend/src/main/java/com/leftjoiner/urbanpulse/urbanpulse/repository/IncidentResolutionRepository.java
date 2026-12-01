package com.leftjoiner.urbanpulse.urbanpulse.repository;

import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentResolutionEntity;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface IncidentResolutionRepository extends JpaRepository<IncidentResolutionEntity, UUID> {
    List<IncidentResolutionEntity> findAllByIncident_IdOrderByCreatedAtAscIdAsc(UUID incidentId);
}
