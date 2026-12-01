package com.leftjoiner.urbanpulse.urbanpulse.controller;

import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentResolutionResponse;
import com.leftjoiner.urbanpulse.urbanpulse.dto.ReviewReasonRequest;
import com.leftjoiner.urbanpulse.urbanpulse.security.UrbanPulsePrincipal;
import com.leftjoiner.urbanpulse.urbanpulse.service.IncidentVerificationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/operator/incidents")
@RequiredArgsConstructor
@SecurityRequirement(name = "bearerAuth")
@ApiResponses({
    @ApiResponse(responseCode = "400", description = "Petición no válida"),
    @ApiResponse(responseCode = "401", description = "Autenticación necesaria"),
    @ApiResponse(responseCode = "403", description = "Rol sin permiso"),
    @ApiResponse(responseCode = "404", description = "Incidencia no encontrada"),
    @ApiResponse(responseCode = "409", description = "Estado incompatible")
})
public class IncidentVerificationController {
    private final IncidentVerificationService service;

    @GetMapping("/{id}/resolutions")
    @Operation(summary = "Consultar intervenciones registradas")
    @ApiResponse(responseCode = "200", description = "Intervenciones de la incidencia")
    public List<IncidentResolutionResponse> resolutions(@PathVariable UUID id) {
        return service.resolutions(id);
    }

    @PostMapping("/{id}/close")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Verificar y cerrar una incidencia resuelta")
    @ApiResponse(responseCode = "204", description = "Incidencia cerrada")
    public void close(@PathVariable UUID id, @AuthenticationPrincipal UrbanPulsePrincipal actor) {
        service.close(id, actor.getId());
    }

    @PostMapping("/{id}/reopen")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Reabrir una incidencia resuelta con motivo")
    @ApiResponse(responseCode = "204", description = "Incidencia reabierta")
    public void reopen(@PathVariable UUID id, @Valid @RequestBody ReviewReasonRequest request,
                       @AuthenticationPrincipal UrbanPulsePrincipal actor) {
        service.reopen(id, actor.getId(), request.reason());
    }
}
