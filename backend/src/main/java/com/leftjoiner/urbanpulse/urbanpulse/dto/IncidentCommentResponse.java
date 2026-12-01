package com.leftjoiner.urbanpulse.urbanpulse.dto;

import java.time.LocalDateTime;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class IncidentCommentResponse {
    private final UUID id;
    private final UUID authorId;
    private final String authorName;
    private final String body;
    private final LocalDateTime createdAt;
    private final String visibility;
}
