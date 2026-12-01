package com.leftjoiner.urbanpulse.urbanpulse.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class IncidentResolutionRequest {
    @NotBlank
    @Size(max = 5000)
    private String description;
}
