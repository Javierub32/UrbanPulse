package com.leftjoiner.urbanpulse.urbanpulse.dto;

import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.AssignmentStatus;
import java.time.LocalDateTime;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class TechnicianAssignmentResponse {
    private UUID id;
    private UUID incidentId;
    private AssignmentStatus status;
    private LocalDateTime assignedAt;
}
