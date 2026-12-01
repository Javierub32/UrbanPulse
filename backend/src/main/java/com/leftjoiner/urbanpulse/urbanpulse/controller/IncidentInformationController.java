package com.leftjoiner.urbanpulse.urbanpulse.controller;

import com.leftjoiner.urbanpulse.urbanpulse.dto.InformationResponseRequest;
import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentInformationRequestResponse;
import com.leftjoiner.urbanpulse.urbanpulse.security.UrbanPulsePrincipal;
import com.leftjoiner.urbanpulse.urbanpulse.service.IncidentInformationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/incidents/{incidentId}/information-request")
@RequiredArgsConstructor
@SecurityRequirement(name = "bearerAuth")
@ApiResponses({
    @ApiResponse(responseCode = "401", description = "Autenticación necesaria"),
    @ApiResponse(responseCode = "403", description = "Rol sin permiso"),
    @ApiResponse(responseCode = "404", description = "Incidencia inexistente o inaccesible")
})
public class IncidentInformationController {
    private final IncidentInformationService service;

    @GetMapping
    @Operation(summary = "Consultar la solicitud de información pendiente")
    @ApiResponses({@ApiResponse(responseCode = "200", description = "Solicitud pendiente"),
            @ApiResponse(responseCode = "204", description = "Sin solicitud pendiente")})
    public ResponseEntity<IncidentInformationRequestResponse> pending(@PathVariable UUID incidentId,
            @AuthenticationPrincipal UrbanPulsePrincipal principal) {
        return service.pending(incidentId, principal).map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    @PostMapping("/response")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Responder a la solicitud de información identificada en el cuerpo")
    @ApiResponses({@ApiResponse(responseCode = "204", description = "Respuesta registrada"),
            @ApiResponse(responseCode = "400", description = "Respuesta no válida"),
            @ApiResponse(responseCode = "409", description = "La solicitud indicada ya no está pendiente")})
    public void respond(@PathVariable UUID incidentId, @Valid @RequestBody InformationResponseRequest request,
                        @AuthenticationPrincipal UrbanPulsePrincipal principal) {
        service.respond(incidentId, principal, request.getRequestId(), request.getResponse());
    }
}
