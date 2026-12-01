package com.leftjoiner.urbanpulse.urbanpulse.service;

import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentResolutionResponse;
import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.StatusChangeEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.UserEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.IncidentStatus;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.UserRole;
import com.leftjoiner.urbanpulse.urbanpulse.exception.IncidentNotFoundException;
import com.leftjoiner.urbanpulse.urbanpulse.mapper.IncidentResolutionMapper;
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
public class IncidentVerificationService {
    private final IncidentRepository incidents;
    private final UserRepository users;
    private final StatusChangeRepository history;
    private final IncidentResolutionRepository resolutions;
    private final IncidentResolutionMapper mapper;

    @Transactional(readOnly = true)
    public List<IncidentResolutionResponse> resolutions(UUID incidentId) {
        if (!incidents.existsById(incidentId)) throw new IncidentNotFoundException();
        return mapper.toDTOList(resolutions.findAllByIncident_IdOrderByCreatedAtAscIdAsc(incidentId));
    }

    @Transactional
    public void close(UUID incidentId, UUID actorId) {
        transition(incidentId, actorId, IncidentStatus.CLOSED, "INCIDENT_CLOSED", null);
    }

    @Transactional
    public void reopen(UUID incidentId, UUID actorId, String reason) {
        if (reason == null || reason.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El motivo es obligatorio.");
        }
        transition(incidentId, actorId, IncidentStatus.REOPENED, "INCIDENT_REOPENED", reason.strip());
    }

    private void transition(UUID incidentId, UUID actorId, IncidentStatus target, String action, String reason) {
        IncidentEntity incident = incidents.findForReview(incidentId).orElseThrow(IncidentNotFoundException::new);
        if (incident.getStatus() != IncidentStatus.RESOLVED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "La incidencia no está pendiente de verificación.");
        }
        UserEntity actor = users.findByIdAndRoleAndActiveTrue(actorId, UserRole.OPERATOR)
                .orElseThrow(IncidentNotFoundException::new);
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        StatusChangeEntity change = new StatusChangeEntity();
        change.setIncident(incident);
        change.setUser(actor);
        change.setPreviousStatus(IncidentStatus.RESOLVED);
        change.setStatus(target);
        change.setChangedAt(now);
        change.setComment(action);
        change.setReason(reason);
        history.save(change);
        incident.setStatus(target);
        incident.setUpdatedAt(now);
    }
}
