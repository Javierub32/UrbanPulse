package com.leftjoiner.urbanpulse.urbanpulse.dto;

import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.IncidentStatus;
import java.time.LocalDateTime;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class IncidentActivityResponse {
    private String id;
    private String type;
    private String category;
    private LocalDateTime occurredAt;
    private String actorName;
    private String actorRole;
    private IncidentStatus previousStatus;
    private IncidentStatus status;
    private String description;
    private UUID relatedResourceId;
}
