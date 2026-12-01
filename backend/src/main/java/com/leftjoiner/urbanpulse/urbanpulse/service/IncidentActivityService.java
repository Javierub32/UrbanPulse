package com.leftjoiner.urbanpulse.urbanpulse.service;

import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentActivityResponse;
import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentResolutionEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.StatusChangeEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.IncidentStatus;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.UserRole;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.AssignmentStatus;
import com.leftjoiner.urbanpulse.urbanpulse.exception.IncidentNotFoundException;
import com.leftjoiner.urbanpulse.urbanpulse.mapper.IncidentActivityMapper;
import com.leftjoiner.urbanpulse.urbanpulse.repository.IncidentCommentRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.AssignmentRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.UserRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.IncidentRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.IncidentResolutionRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.StatusChangeRepository;
import com.leftjoiner.urbanpulse.urbanpulse.security.UrbanPulsePrincipal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class IncidentActivityService {
    private final IncidentRepository incidents;
    private final StatusChangeRepository history;
    private final IncidentCommentRepository comments;
    private final AssignmentRepository assignments;
    private final UserRepository users;
    private final IncidentResolutionRepository resolutions;
    private final IncidentActivityMapper mapper;

    @Transactional(readOnly = true)
    public List<IncidentActivityResponse> list(UUID incidentId, UrbanPulsePrincipal principal) {
        IncidentEntity incident = (switch (principal.getRole()) {
            case OPERATOR, ADMINISTRATOR, ANALYST -> incidents.findById(incidentId);
            case CITIZEN -> incidents.findByIdAndUserId(incidentId, principal.getId());
            case TECHNICIAN -> incidents.findAssignedById(incidentId, principal.getId());
        }).orElseThrow(IncidentNotFoundException::new);
        boolean operator = principal.getRole() == UserRole.OPERATOR;
        boolean citizen = principal.getRole() == UserRole.CITIZEN;
        List<StatusChangeEntity> changes = history.findAllByIncidentIdOrderByChangedAtAscIdAsc(incidentId);
        List<IncidentActivityResponse> activity = new ArrayList<>();
        boolean creationRecorded = changes.stream().anyMatch(c -> c.getPreviousStatus() == null
                && c.getStatus() == IncidentStatus.REPORTED && (c.getComment() == null || "INCIDENT_REPORTED".equals(c.getComment())));
        if (!creationRecorded && incident.getRegisteredAt() != null) {
            activity.add(new IncidentActivityResponse("incident:" + incident.getId(), "INCIDENT_REPORTED", "STATUS",
                    incident.getRegisteredAt(), null, null, null, IncidentStatus.REPORTED, null, null));
        }
        Map<UUID, IncidentResolutionEntity> byAssignment = operator
                ? resolutions.findAllByIncident_IdOrderByCreatedAtAscIdAsc(incidentId).stream()
                    .collect(Collectors.toMap(r -> r.getAssignment().getId(), Function.identity(), (first, last) -> last))
                : Map.of();
        for (StatusChangeEntity change : changes) {
            if (citizen && internalSameState(change)) continue;
            IncidentResolutionEntity resolution = operator && "INCIDENT_RESOLVED".equals(change.getComment())
                    && change.getAssignment() != null ? byAssignment.get(change.getAssignment().getId()) : null;
            activity.add(mapper.status(change, operator, resolution == null ? null : resolution.getDescription(),
                    resolution == null ? null : resolution.getId()));
        }
        if (operator || principal.getRole() == UserRole.ADMINISTRATOR || principal.getRole() == UserRole.ANALYST) {
            comments.findAllByIncidentIdOrderByCreatedAtAscIdAsc(incidentId).stream().map(mapper::comment).forEach(activity::add);
        } else if (principal.getRole() == UserRole.TECHNICIAN) {
            var technician = users.findByIdAndRoleAndActiveTrue(principal.getId(), UserRole.TECHNICIAN)
                    .orElseThrow(IncidentNotFoundException::new);
            UUID teamId = technician.getTeam() == null ? null : technician.getTeam().getId();
            if (assignments.hasTechnicianWork(incidentId, principal.getId(), teamId,
                    List.of(AssignmentStatus.PENDING, AssignmentStatus.ACCEPTED, AssignmentStatus.IN_PROGRESS), AssignmentStatus.PENDING)) {
                comments.findAllByIncidentIdOrderByCreatedAtAscIdAsc(incidentId).stream().map(mapper::comment).forEach(activity::add);
            }
        }
        activity.sort(Comparator.comparing(IncidentActivityResponse::getOccurredAt,
                Comparator.nullsLast(Comparator.naturalOrder())).thenComparing(IncidentActivityResponse::getId));
        return activity;
    }

    private boolean internalSameState(StatusChangeEntity change) {
        if (change.getPreviousStatus() != change.getStatus() || change.getComment() == null) return false;
        return java.util.Set.of("ASSIGNMENT_ACCEPTED", "ASSIGNMENT_REJECTED", "ASSIGNMENT_CANCELLED").contains(change.getComment());
    }
}
