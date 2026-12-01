package com.leftjoiner.urbanpulse.urbanpulse.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
public class IncidentCommentRequest {
    @NotBlank
    @Size(max = 2000)
    private String body;
}
