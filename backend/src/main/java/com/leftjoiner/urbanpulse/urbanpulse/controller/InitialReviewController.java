package com.leftjoiner.urbanpulse.urbanpulse.controller;

import com.leftjoiner.urbanpulse.urbanpulse.dto.*;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.IncidentStatus;
import com.leftjoiner.urbanpulse.urbanpulse.security.UrbanPulsePrincipal;
import com.leftjoiner.urbanpulse.urbanpulse.service.InitialReviewService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/operator/reviews")
@RequiredArgsConstructor
public class InitialReviewController {
    private final InitialReviewService service;
    @GetMapping
    public Page<IncidentListItemResponse> pending(@RequestParam(defaultValue = "0") int page,
                                                   @RequestParam(defaultValue = "20") int size) {
        return service.pending(page, size);
    }
    @PostMapping("/{id}/edit")
    @Operation(summary = "Editar categoría, prioridad y ubicación de una incidencia en cualquier estado",
        description = "Solo para operadores. Conserva el estado y registra los campos modificados en el historial.")
    @SecurityRequirement(name = "bearerAuth")
    @ApiResponses({@ApiResponse(responseCode = "200", description = "Cambios guardados o sin cambios"),
        @ApiResponse(responseCode = "400", description = "Datos no válidos"),
        @ApiResponse(responseCode = "401", description = "Autenticación necesaria"),
        @ApiResponse(responseCode = "403", description = "Operación reservada a operadores"),
        @ApiResponse(responseCode = "404", description = "Incidencia no encontrada")})
    public void edit(@PathVariable UUID id, @Valid @RequestBody ReviewEditRequest request,
                     @AuthenticationPrincipal UrbanPulsePrincipal actor) {
        service.edit(id, request, actor.getId());
    }
    @PostMapping("/{id}/validate")
    public void validate(@PathVariable UUID id, @AuthenticationPrincipal UrbanPulsePrincipal actor) {
        service.act(id, actor.getId(), IncidentStatus.VALIDATED, null, "VALIDATED");
    }
    @PostMapping("/{id}/reject")
    public void reject(@PathVariable UUID id, @Valid @RequestBody ReviewReasonRequest request,
                       @AuthenticationPrincipal UrbanPulsePrincipal actor) {
        service.act(id, actor.getId(), IncidentStatus.REJECTED, request.reason(), "REJECTED");
    }
    @PostMapping("/{id}/request-information")
    public void requestInformation(@PathVariable UUID id, @Valid @RequestBody ReviewReasonRequest request,
                                   @AuthenticationPrincipal UrbanPulsePrincipal actor) {
        service.act(id, actor.getId(), IncidentStatus.REPORTED, request.reason(), "INFORMATION_REQUESTED");
    }
    @PostMapping("/{id}/information-request/{requestId}/cancel")
    public void cancelInformation(@PathVariable UUID id, @PathVariable UUID requestId,
                                  @Valid @RequestBody ReviewReasonRequest request,
                                  @AuthenticationPrincipal UrbanPulsePrincipal actor) {
        service.cancelInformation(id, requestId, actor.getId(), request.reason());
    }
}
