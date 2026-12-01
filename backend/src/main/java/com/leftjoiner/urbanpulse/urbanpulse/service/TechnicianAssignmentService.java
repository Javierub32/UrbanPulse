package com.leftjoiner.urbanpulse.urbanpulse.service;

import com.leftjoiner.urbanpulse.urbanpulse.entity.AssignmentEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentResolutionEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.StatusChangeEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.UserEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.AssignmentStatus;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.IncidentStatus;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.UserRole;
import com.leftjoiner.urbanpulse.urbanpulse.dto.TechnicianAssignmentResponse;
import com.leftjoiner.urbanpulse.urbanpulse.mapper.TechnicianAssignmentMapper;
import com.leftjoiner.urbanpulse.urbanpulse.exception.IncidentNotFoundException;
import com.leftjoiner.urbanpulse.urbanpulse.repository.AssignmentRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.IncidentRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.IncidentResolutionRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.StatusChangeRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.UserRepository;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@RequiredArgsConstructor
public class TechnicianAssignmentService {
    private static final List<AssignmentStatus> ACTIVE = List.of(
            AssignmentStatus.PENDING, AssignmentStatus.ACCEPTED, AssignmentStatus.IN_PROGRESS);
    private final AssignmentRepository assignments;
    private final IncidentRepository incidents;
    private final StatusChangeRepository history;
    private final UserRepository users;
    private final TechnicianAssignmentMapper mapper;
    private final IncidentResolutionRepository resolutions;

    @Transactional(readOnly = true)
    public List<TechnicianAssignmentResponse> list(UUID userId) {
        UserEntity actor = users.findByIdAndRoleAndActiveTrue(userId, UserRole.TECHNICIAN)
                .orElseThrow(IncidentNotFoundException::new);
        UUID teamId = actor.getTeam() == null ? null : actor.getTeam().getId();
        return assignments.findTechnicianWork(userId, teamId, ACTIVE, AssignmentStatus.PENDING).stream()
                .map(mapper::toDTO).toList();
    }

    @Transactional
    public void accept(UUID assignmentId, UUID userId) {
        Context context = load(assignmentId, userId);
        require(context, IncidentStatus.ASSIGNED, AssignmentStatus.PENDING);
        context.assignment().setStatus(AssignmentStatus.ACCEPTED);
        context.assignment().setAcceptedBy(context.actor());
        record(context, IncidentStatus.ASSIGNED, "ASSIGNMENT_ACCEPTED", null);
    }

    @Transactional
    public void reject(UUID assignmentId, UUID userId, String reason) {
        Context context = load(assignmentId, userId);
        require(context, IncidentStatus.ASSIGNED, AssignmentStatus.PENDING);
        if (reason == null || reason.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El motivo es obligatorio.");
        }
        context.assignment().setStatus(AssignmentStatus.REJECTED);
        assignments.flush();
        IncidentStatus result = assignments.countByIncident_IdAndStatusIn(context.incident().getId(), ACTIVE) == 0
                ? IncidentStatus.VALIDATED : IncidentStatus.ASSIGNED;
        record(context, result, "ASSIGNMENT_REJECTED", reason.strip());
    }

    @Transactional
    public void start(UUID assignmentId, UUID userId) {
        Context context = load(assignmentId, userId);
        require(context, IncidentStatus.ASSIGNED, AssignmentStatus.ACCEPTED);
        if (context.assignment().getAcceptedBy() == null
                || !context.assignment().getAcceptedBy().getId().equals(userId)) {
            throw new IncidentNotFoundException();
        }
        context.assignment().setStatus(AssignmentStatus.IN_PROGRESS);
        context.assignment().setStartedAt(LocalDateTime.now(ZoneOffset.UTC));
        record(context, IncidentStatus.IN_PROGRESS, "WORK_STARTED", null);
    }

    @Transactional
    public void resolve(UUID assignmentId, UUID userId, String description) {
        Context context = load(assignmentId, userId);
        require(context, IncidentStatus.IN_PROGRESS, AssignmentStatus.IN_PROGRESS);
        if (context.assignment().getAcceptedBy() == null
                || !context.assignment().getAcceptedBy().getId().equals(userId)) {
            throw new IncidentNotFoundException();
        }
        if (description == null || description.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La descripción es obligatoria.");
        }
        context.assignment().setStatus(AssignmentStatus.COMPLETED);
        assignments.flush();
        if (assignments.countByIncident_IdAndStatusIn(context.incident().getId(), ACTIVE) > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Hay otras asignaciones activas.");
        }
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        IncidentResolutionEntity resolution = new IncidentResolutionEntity();
        resolution.setIncident(context.incident());
        resolution.setAssignment(context.assignment());
        resolution.setAuthor(context.actor());
        resolution.setDescription(description.strip());
        resolution.setCreatedAt(now);
        resolutions.save(resolution);
        context.assignment().setFinishedAt(now);
        record(context, IncidentStatus.RESOLVED, "INCIDENT_RESOLVED", null);
    }

    private Context load(UUID assignmentId, UUID userId) {
        UUID incidentId = assignments.findIncidentId(assignmentId).orElseThrow(IncidentNotFoundException::new);
        IncidentEntity incident = incidents.findForReview(incidentId).orElseThrow(IncidentNotFoundException::new);
        AssignmentEntity assignment = assignments.findById(assignmentId).orElseThrow(IncidentNotFoundException::new);
        UserEntity actor = users.findByIdAndRoleAndActiveTrue(userId, UserRole.TECHNICIAN)
                .orElseThrow(IncidentNotFoundException::new);
        boolean direct = assignment.getTechnician() != null && assignment.getTechnician().getId().equals(userId);
        boolean team = assignment.getAssignedTeam() != null && actor.getTeam() != null
                && assignment.getAssignedTeam().getId().equals(actor.getTeam().getId());
        if (!direct && !team) throw new IncidentNotFoundException();
        return new Context(incident, assignment, actor);
    }

    private void require(Context context, IncidentStatus incidentStatus, AssignmentStatus assignmentStatus) {
        if (context.incident().getStatus() != incidentStatus || context.assignment().getStatus() != assignmentStatus) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "La acción no es compatible con el estado actual.");
        }
    }

    private void record(Context context, IncidentStatus result, String action, String reason) {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        StatusChangeEntity change = new StatusChangeEntity();
        change.setIncident(context.incident());
        change.setAssignment(context.assignment());
        change.setUser(context.actor());
        change.setPreviousStatus(context.incident().getStatus());
        change.setStatus(result);
        change.setChangedAt(now);
        change.setComment(action);
        change.setReason(reason);
        history.save(change);
        context.incident().setStatus(result);
        context.incident().setUpdatedAt(now);
    }

    private record Context(IncidentEntity incident, AssignmentEntity assignment, UserEntity actor) {}
}
