package com.leftjoiner.urbanpulse.urbanpulse.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public record WithdrawAssignmentRequest(@NotNull UUID assignmentId, @NotBlank @Size(max = 2000) String reason) {}
