package com.leftjoiner.urbanpulse.urbanpulse.mapper;

import com.leftjoiner.urbanpulse.urbanpulse.dto.TechnicianAssignmentResponse;
import com.leftjoiner.urbanpulse.urbanpulse.entity.AssignmentEntity;
import org.springframework.stereotype.Component;

@Component
public class TechnicianAssignmentMapper extends MapperDTO<TechnicianAssignmentResponse, AssignmentEntity> {
    @Override
    public TechnicianAssignmentResponse toDTO(AssignmentEntity assignment) {
        return new TechnicianAssignmentResponse(assignment.getId(), assignment.getIncident().getId(),
                assignment.getStatus(), assignment.getAssignedAt());
    }
}
