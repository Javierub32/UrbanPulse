package com.leftjoiner.urbanpulse.urbanpulse.service;

import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentRequest;
import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentDetailResponse;
import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentAtmosphericDataResponse;
import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentHistoryResponse;
import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentListItemResponse;
import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentPageResponse;
import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentResponse;
import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.UserEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.IncidentStatus;
import com.leftjoiner.urbanpulse.urbanpulse.exception.IncidentNotFoundException;
import com.leftjoiner.urbanpulse.urbanpulse.exception.InvalidPaginationException;
import com.leftjoiner.urbanpulse.urbanpulse.mapper.IncidentMapper;
import com.leftjoiner.urbanpulse.urbanpulse.mapper.AtmosphericContextMapper;
import com.leftjoiner.urbanpulse.urbanpulse.mapper.StatusChangeMapper;
import com.leftjoiner.urbanpulse.urbanpulse.repository.IncidentRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.UrbanContextRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.StatusChangeRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.UserRepository;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.transaction.annotation.Transactional;
import com.leftjoiner.urbanpulse.urbanpulse.security.UrbanPulsePrincipal;
import org.springframework.security.access.AccessDeniedException;

@Service
@RequiredArgsConstructor
public class IncidentService {
    private final IncidentRepository incidentRepository;
    private final UserRepository userRepository;
    private final IncidentMapper incidentMapper;
    private final StatusChangeRepository statusChangeRepository;
    private final StatusChangeMapper statusChangeMapper;
    private final AtmosphericIncidentEnrichmentService atmosphericIncidentEnrichmentService;
    private final UrbanContextRepository urbanContextRepository;
    private final AtmosphericContextMapper atmosphericContextMapper;

    private static final int MAX_PAGE_SIZE = 100;

    @Transactional
    public IncidentResponse create(IncidentRequest request, UUID authenticatedUserId) {
        UserEntity user = userRepository.findById(authenticatedUserId)
                .filter(candidate -> Boolean.TRUE.equals(candidate.getActive()))
                .orElseThrow(() -> new BadCredentialsException("Credencial no válida."));
        IncidentEntity incident = incidentMapper.toEntity(request);
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        incident.setUser(user);
        incident.setStatus(IncidentStatus.REPORTED);
        if (incident.getRegisteredAt() == null) {
            incident.setRegisteredAt(now);
        }
        incident.setUpdatedAt(now);
        IncidentEntity savedIncident = incidentRepository.save(incident);
        atmosphericIncidentEnrichmentService.enrich(savedIncident);
        return incidentMapper.toDTO(savedIncident);
    }

    @Transactional(readOnly = true)
    public IncidentPageResponse listIncidents(UUID userId, int page, int size) {
        if (page < 0 || size < 1 || size > MAX_PAGE_SIZE) {
            throw new InvalidPaginationException();
        }

        Pageable pageable = PageRequest.of(
                page,
                size,
                Sort.by(Sort.Order.desc("registeredAt"), Sort.Order.desc("id")));

        Page<IncidentEntity> result = incidentRepository.findAllByUserId(userId, pageable);
        List<IncidentListItemResponse> incidents = result.getContent().stream()
                .map(incidentMapper::toListItemDTO)
                .toList();

        return new IncidentPageResponse(
                incidents,
                result.getNumber(),
                result.getSize(),
                result.getTotalElements(),
                result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public IncidentDetailResponse getIncidentDetail(UUID incidentId, UrbanPulsePrincipal principal) {
        IncidentEntity incident = requireAccessibleIncident(incidentId, principal);
        IncidentResponse response = incidentMapper.toDTO(incident);
        List<IncidentHistoryResponse> history = statusChangeRepository
                .findAllByIncidentIdOrderByChangedAtAsc(incidentId)
                .stream()
                .map(change -> statusChangeMapper.toDTO(change, principal.getRole() == com.leftjoiner.urbanpulse.urbanpulse.entity.enums.UserRole.OPERATOR))
                .toList();
        List<IncidentAtmosphericDataResponse> atmosphericData = urbanContextRepository
                .findAllByIncident_IdAndKeyInOrderByKeyAsc(incidentId,
                        List.of("precipitation", "pm2_5", "pm10", "nitrogen_dioxide"))
                .stream()
                .map(atmosphericContextMapper::toDTO)
                .toList();
        return new IncidentDetailResponse(response, history, atmosphericData, incident.getNormalizedAddress());
    }

    IncidentEntity requireAccessibleIncident(UUID incidentId, UrbanPulsePrincipal principal) {
        return (switch (principal.getRole()) {
            case OPERATOR, ADMINISTRATOR, ANALYST -> incidentRepository.findById(incidentId);
            case CITIZEN -> incidentRepository.findByIdAndUserId(incidentId, principal.getId());
            case TECHNICIAN -> incidentRepository.findAssignedById(incidentId, principal.getId());
            default -> throw new AccessDeniedException("Acceso denegado");
        }).orElseThrow(IncidentNotFoundException::new);
    }

    @Transactional(readOnly = true)
    public List<IncidentListItemResponse> listAccessibleIncidents(UrbanPulsePrincipal principal) {
        List<IncidentEntity> accessible = switch (principal.getRole()) {
            case OPERATOR, ADMINISTRATOR, ANALYST -> incidentRepository.findAllByOrderByRegisteredAtDescIdDesc();
            case CITIZEN -> incidentRepository.findAllByUserIdOrderByRegisteredAtDescIdDesc(principal.getId());
            case TECHNICIAN -> incidentRepository.findAssignedTo(principal.getId());
            default -> throw new AccessDeniedException("Acceso denegado");
        };
        return accessible.stream()
                .map(incidentMapper::toListItemDTO)
                .toList();
    }
}
