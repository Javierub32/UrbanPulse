package com.leftjoiner.urbanpulse.urbanpulse.repository;

import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentCommentEntity;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface IncidentCommentRepository extends JpaRepository<IncidentCommentEntity, UUID> {
    List<IncidentCommentEntity> findAllByIncidentIdOrderByCreatedAtAscIdAsc(UUID incidentId);
}
