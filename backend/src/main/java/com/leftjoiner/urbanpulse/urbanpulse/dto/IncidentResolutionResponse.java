package com.leftjoiner.urbanpulse.urbanpulse.dto;

import java.time.LocalDateTime;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class IncidentResolutionResponse {
    private UUID id;
    private UUID assignmentId;
    private UUID authorId;
    private String authorName;
    private String description;
    private LocalDateTime createdAt;
}
