package com.leftjoiner.urbanpulse.urbanpulse.service;

import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentInformationRequestResponse;
import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentInformationRequestEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.StatusChangeEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.IncidentStatus;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.UserRole;
import com.leftjoiner.urbanpulse.urbanpulse.exception.IncidentNotFoundException;
import com.leftjoiner.urbanpulse.urbanpulse.mapper.IncidentInformationRequestMapper;
import com.leftjoiner.urbanpulse.urbanpulse.repository.IncidentInformationRequestRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.IncidentRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.StatusChangeRepository;
import com.leftjoiner.urbanpulse.urbanpulse.security.UrbanPulsePrincipal;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@RequiredArgsConstructor
public class IncidentInformationService {
    private final IncidentRepository incidents;
    private final IncidentInformationRequestRepository requests;
    private final StatusChangeRepository history;
    private final IncidentInformationRequestMapper mapper;

    @Transactional(readOnly = true)
    public Optional<IncidentInformationRequestResponse> pending(UUID incidentId, UrbanPulsePrincipal principal) {
        IncidentEntity incident = accessible(incidentId, principal, false);
        if (incident.getStatus() != IncidentStatus.REPORTED) return Optional.empty();
        return requests.findByIncident_IdAndRespondedAtIsNullAndCancelledAtIsNull(incidentId).map(mapper::toDTO);
    }

    @Transactional
    public void respond(UUID incidentId, UrbanPulsePrincipal principal, UUID requestId, String response) {
        IncidentEntity incident = accessible(incidentId, principal, true);
        if (incident.getStatus() != IncidentStatus.REPORTED)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "La incidencia ya no está en revisión.");
        if (response == null || response.isBlank())
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La respuesta es obligatoria.");
        IncidentInformationRequestEntity request = requests.findByIncident_IdAndRespondedAtIsNullAndCancelledAtIsNull(incidentId)
                .filter(pending -> pending.getId().equals(requestId))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT, "La solicitud ha cambiado o ya fue respondida."));
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        request.setResponse(response.strip());
        request.setRespondedAt(now);
        StatusChangeEntity change = new StatusChangeEntity();
        change.setIncident(incident);
        change.setUser(incident.getUser());
        change.setPreviousStatus(IncidentStatus.REPORTED);
        change.setStatus(IncidentStatus.REPORTED);
        change.setChangedAt(now);
        change.setComment("INFORMATION_PROVIDED");
        change.setReason(response.strip());
        history.save(change);
        incident.setUpdatedAt(now);
    }

    private IncidentEntity accessible(UUID id, UrbanPulsePrincipal principal, boolean lock) {
        IncidentEntity incident = (lock ? incidents.findForReview(id) : incidents.findById(id))
                .orElseThrow(IncidentNotFoundException::new);
        if (principal.getRole() == UserRole.CITIZEN && incident.getUser().getId().equals(principal.getId())) return incident;
        if (!lock && principal.getRole() == UserRole.OPERATOR) return incident;
        throw new IncidentNotFoundException();
    }
}
