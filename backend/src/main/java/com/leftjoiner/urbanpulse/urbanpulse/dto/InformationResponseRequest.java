package com.leftjoiner.urbanpulse.urbanpulse.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class InformationResponseRequest {
    @NotNull
    private UUID requestId;

    @NotBlank
    @Size(max = 5000)
    private String response;
}
