package com.leftjoiner.urbanpulse.urbanpulse.service;

import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentCommentResponse;
import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentCommentEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentEntity;
import com.leftjoiner.urbanpulse.urbanpulse.exception.IncidentNotFoundException;
import com.leftjoiner.urbanpulse.urbanpulse.mapper.IncidentCommentMapper;
import com.leftjoiner.urbanpulse.urbanpulse.repository.IncidentCommentRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.AssignmentRepository;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.AssignmentStatus;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.UserRole;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.IncidentStatus;
import com.leftjoiner.urbanpulse.urbanpulse.repository.IncidentRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.UserRepository;
import com.leftjoiner.urbanpulse.urbanpulse.security.UrbanPulsePrincipal;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class IncidentCommentService {
    private final IncidentRepository incidents;
    private final IncidentCommentRepository comments;
    private final UserRepository users;
    private final IncidentCommentMapper mapper;
    private final AssignmentRepository assignments;

    @Transactional(readOnly = true)
    public List<IncidentCommentResponse> list(UUID incidentId, UrbanPulsePrincipal principal) {
        accessible(incidentId, principal, false);
        return mapper.toDTOList(comments.findAllByIncidentIdOrderByCreatedAtAscIdAsc(incidentId));
    }

    @Transactional
    public IncidentCommentResponse create(UUID incidentId, UrbanPulsePrincipal principal, String body) {
        if (principal.getRole() != UserRole.OPERATOR && principal.getRole() != UserRole.TECHNICIAN)
            throw new AccessDeniedException("Acceso denegado");
        IncidentEntity incident = accessible(incidentId, principal, true);
        if (incident.getStatus() == IncidentStatus.CLOSED || incident.getStatus() == IncidentStatus.REJECTED)
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT,
                    "No se pueden añadir comentarios a una incidencia finalizada.");
        var author = users.findById(principal.getId()).filter(user -> Boolean.TRUE.equals(user.getActive()))
                .orElseThrow(() -> new BadCredentialsException("Credencial no válida."));
        IncidentCommentEntity comment = new IncidentCommentEntity();
        comment.setIncident(incident);
        comment.setAuthor(author);
        comment.setBody(body.strip());
        comment.setCreatedAt(LocalDateTime.now(ZoneOffset.UTC));
        return mapper.toDTO(comments.save(comment));
    }

    private IncidentEntity accessible(UUID id, UrbanPulsePrincipal principal, boolean lock) {
        return (switch (principal.getRole()) {
            case OPERATOR, ADMINISTRATOR, ANALYST -> lock ? incidents.findForReview(id) : incidents.findById(id);
            case TECHNICIAN -> {
                var incident = lock ? incidents.findForReview(id) : incidents.findById(id);
                var technician = users.findByIdAndRoleAndActiveTrue(principal.getId(), UserRole.TECHNICIAN)
                        .orElseThrow(IncidentNotFoundException::new);
                UUID teamId = technician.getTeam() == null ? null : technician.getTeam().getId();
                boolean active = assignments.hasTechnicianWork(id, principal.getId(), teamId,
                        List.of(AssignmentStatus.PENDING, AssignmentStatus.ACCEPTED, AssignmentStatus.IN_PROGRESS),
                        AssignmentStatus.PENDING);
                yield active ? incident : java.util.Optional.<IncidentEntity>empty();
            }
            default -> throw new AccessDeniedException("Acceso denegado");
        }).orElseThrow(IncidentNotFoundException::new);
    }
}
