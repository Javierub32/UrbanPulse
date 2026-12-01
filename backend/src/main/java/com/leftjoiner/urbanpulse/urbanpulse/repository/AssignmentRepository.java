package com.leftjoiner.urbanpulse.urbanpulse.repository;

import com.leftjoiner.urbanpulse.urbanpulse.entity.AssignmentEntity;
import java.util.UUID;
import java.util.Collection;
import java.util.Optional;
import java.util.List;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.AssignmentStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AssignmentRepository extends JpaRepository<AssignmentEntity, UUID> {
    @Query("select a.incident.id from AssignmentEntity a where a.id = :id")
    Optional<UUID> findIncidentId(@Param("id") UUID id);

    long countByIncident_IdAndStatusIn(UUID incidentId, Collection<AssignmentStatus> statuses);
    List<AssignmentEntity> findAllByIncident_IdAndStatusIn(UUID incidentId, Collection<AssignmentStatus> statuses);

    @Query("""
        select a from AssignmentEntity a
        where a.status in :statuses and (
          a.technician.id = :userId or
          (a.assignedTeam.id = :teamId and (a.status = :pending or a.acceptedBy.id = :userId))
        ) order by a.assignedAt desc, a.id desc
        """)
    List<AssignmentEntity> findTechnicianWork(@Param("userId") UUID userId, @Param("teamId") UUID teamId,
            @Param("statuses") Collection<AssignmentStatus> statuses, @Param("pending") AssignmentStatus pending);

    @Query("""
        select (count(a) > 0) from AssignmentEntity a where a.incident.id = :incidentId
          and a.status in :statuses and (a.technician.id = :userId or
            (a.assignedTeam.id = :teamId and (a.status = :pending or a.acceptedBy.id = :userId)))
        """)
    boolean hasTechnicianWork(@Param("incidentId") UUID incidentId, @Param("userId") UUID userId,
            @Param("teamId") UUID teamId, @Param("statuses") Collection<AssignmentStatus> statuses,
            @Param("pending") AssignmentStatus pending);
}
