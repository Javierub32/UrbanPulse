package com.leftjoiner.urbanpulse.urbanpulse.dto;

import java.time.LocalDateTime;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class IncidentInformationRequestResponse {
    private UUID id;
    private String reason;
    private LocalDateTime requestedAt;
}
