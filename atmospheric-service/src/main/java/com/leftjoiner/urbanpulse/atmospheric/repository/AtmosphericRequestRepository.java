package com.leftjoiner.urbanpulse.atmospheric.repository;

import com.leftjoiner.urbanpulse.atmospheric.entity.AtmosphericRequest;
import com.leftjoiner.urbanpulse.atmospheric.entity.ObservationHour;
import com.leftjoiner.urbanpulse.atmospheric.entity.RequestStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.time.Instant;

import java.util.List;
import java.util.UUID;

public interface AtmosphericRequestRepository extends JpaRepository<AtmosphericRequest, UUID> {
    List<AtmosphericRequest> findByStatus(RequestStatus status);

    @Query("""
            select r from AtmosphericRequest r
            where r.status in (PENDING, PARTIAL) and r.incompleteResponses < :limit
              and r.registeredAt <= :now and r.registeredAt < :cutoff
            order by r.lastAttemptAt asc nulls first, r.registeredAt, r.incidentId
            """)
    List<AtmosphericRequest> findEligible(int limit, Instant now, Instant cutoff, Pageable page);

    default List<AtmosphericRequest> findWork(int limit, Instant now, Pageable page) {
        return findEligible(limit, now, ObservationHour.exclusiveCutoff(now), page);
    }

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from AtmosphericRequest r where r.incidentId = :id")
    Optional<AtmosphericRequest> lockByIncidentId(UUID id);
}
