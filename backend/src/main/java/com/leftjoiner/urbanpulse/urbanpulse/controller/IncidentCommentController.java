package com.leftjoiner.urbanpulse.urbanpulse.controller;

import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentCommentRequest;
import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentCommentResponse;
import com.leftjoiner.urbanpulse.urbanpulse.security.UrbanPulsePrincipal;
import com.leftjoiner.urbanpulse.urbanpulse.service.IncidentCommentService;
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
@RequestMapping("/api/incidents/{incidentId}/comments")
@RequiredArgsConstructor
public class IncidentCommentController {
    private final IncidentCommentService comments;

    @Operation(summary = "Consultar comentarios internos", description = "Solo personal autorizado. Los técnicos solo acceden a incidencias asignadas.", security = @SecurityRequirement(name = "bearerAuth"))
    @ApiResponses({@ApiResponse(responseCode = "200", description = "Comentarios en orden cronológico"),
            @ApiResponse(responseCode = "401", description = "Autenticación necesaria"),
            @ApiResponse(responseCode = "403", description = "Rol sin permiso"),
            @ApiResponse(responseCode = "404", description = "Incidencia inexistente o no accesible")})
    @GetMapping
    public List<IncidentCommentResponse> list(@PathVariable UUID incidentId, @AuthenticationPrincipal UrbanPulsePrincipal principal) {
        return comments.list(incidentId, principal);
    }

    @Operation(summary = "Añadir comentario interno", description = "Texto obligatorio de hasta 2000 caracteres; el autor y la fecha se obtienen en el servidor.", security = @SecurityRequirement(name = "bearerAuth"))
    @ApiResponses({@ApiResponse(responseCode = "201", description = "Comentario creado"),
            @ApiResponse(responseCode = "400", description = "Texto no válido"),
            @ApiResponse(responseCode = "401", description = "Autenticación necesaria"),
            @ApiResponse(responseCode = "403", description = "Rol sin permiso"),
            @ApiResponse(responseCode = "404", description = "Incidencia inexistente o no accesible")})
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public IncidentCommentResponse create(@PathVariable UUID incidentId, @Valid @RequestBody IncidentCommentRequest request,
                                          @AuthenticationPrincipal UrbanPulsePrincipal principal) {
        return comments.create(incidentId, principal, request.getBody());
    }
}
