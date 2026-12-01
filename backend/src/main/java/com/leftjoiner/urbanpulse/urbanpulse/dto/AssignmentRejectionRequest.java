package com.leftjoiner.urbanpulse.urbanpulse.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class AssignmentRejectionRequest {
    @NotBlank
    @Size(max = 2000)
    private String reason;
}
