package com.leftjoiner.urbanpulse.urbanpulse.mapper;

import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentResolutionResponse;
import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentResolutionEntity;
import org.springframework.stereotype.Component;

@Component
public class IncidentResolutionMapper extends MapperDTO<IncidentResolutionResponse, IncidentResolutionEntity> {
    @Override
    public IncidentResolutionResponse toDTO(IncidentResolutionEntity resolution) {
        return new IncidentResolutionResponse(resolution.getId(), resolution.getAssignment().getId(),
                resolution.getAuthor().getId(), resolution.getAuthor().getName(),
                resolution.getDescription(), resolution.getCreatedAt());
    }
}
