package com.leftjoiner.urbanpulse.urbanpulse.controller;

import com.leftjoiner.urbanpulse.urbanpulse.dto.AssignmentRejectionRequest;
import com.leftjoiner.urbanpulse.urbanpulse.dto.TechnicianAssignmentResponse;
import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentResolutionRequest;
import com.leftjoiner.urbanpulse.urbanpulse.security.UrbanPulsePrincipal;
import com.leftjoiner.urbanpulse.urbanpulse.service.TechnicianAssignmentService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import java.util.UUID;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/technician/assignments")
@RequiredArgsConstructor
@SecurityRequirement(name = "bearerAuth")
@ApiResponses({
    @ApiResponse(responseCode = "400", description = "Petición no válida"),
    @ApiResponse(responseCode = "401", description = "Autenticación necesaria"),
    @ApiResponse(responseCode = "403", description = "Rol sin permiso"),
    @ApiResponse(responseCode = "404", description = "Asignación inexistente o no accesible"),
    @ApiResponse(responseCode = "409", description = "Estado incompatible")
})
public class TechnicianAssignmentController {
    private final TechnicianAssignmentService service;

    @GetMapping
    @Operation(summary = "Consultar las asignaciones activas del técnico")
    @ApiResponse(responseCode = "200", description = "Asignaciones disponibles o aceptadas por el técnico")
    public List<TechnicianAssignmentResponse> list(@AuthenticationPrincipal UrbanPulsePrincipal principal) {
        return service.list(principal.getId());
    }

    @PostMapping("/{id}/accept")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Aceptar una asignación pendiente")
    @ApiResponse(responseCode = "204", description = "Asignación aceptada")
    public void accept(@PathVariable UUID id, @AuthenticationPrincipal UrbanPulsePrincipal principal) {
        service.accept(id, principal.getId());
    }

    @PostMapping("/{id}/reject")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Rechazar una asignación pendiente con motivo")
    @ApiResponse(responseCode = "204", description = "Asignación rechazada")
    public void reject(@PathVariable UUID id, @Valid @RequestBody AssignmentRejectionRequest request,
                       @AuthenticationPrincipal UrbanPulsePrincipal principal) {
        service.reject(id, principal.getId(), request.getReason());
    }

    @PostMapping("/{id}/start")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Iniciar una asignación aceptada")
    @ApiResponse(responseCode = "204", description = "Intervención iniciada")
    public void start(@PathVariable UUID id, @AuthenticationPrincipal UrbanPulsePrincipal principal) {
        service.start(id, principal.getId());
    }

    @PostMapping("/{id}/resolve")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Resolver la intervención con una descripción")
    @ApiResponse(responseCode = "204", description = "Intervención resuelta")
    public void resolve(@PathVariable UUID id, @Valid @RequestBody IncidentResolutionRequest request,
                        @AuthenticationPrincipal UrbanPulsePrincipal principal) {
        service.resolve(id, principal.getId(), request.getDescription());
    }
}
