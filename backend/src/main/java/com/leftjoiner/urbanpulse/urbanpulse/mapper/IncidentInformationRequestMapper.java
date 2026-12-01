package com.leftjoiner.urbanpulse.urbanpulse.mapper;

import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentInformationRequestResponse;
import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentInformationRequestEntity;
import org.springframework.stereotype.Component;

@Component
public class IncidentInformationRequestMapper extends MapperDTO<IncidentInformationRequestResponse, IncidentInformationRequestEntity> {
    @Override
    public IncidentInformationRequestResponse toDTO(IncidentInformationRequestEntity request) {
        return new IncidentInformationRequestResponse(request.getId(), request.getReason(), request.getRequestedAt());
    }
}
