package com.leftjoiner.urbanpulse.atmospheric.controller;

import com.leftjoiner.urbanpulse.atmospheric.dto.AtmosphericDataResponse;
import com.leftjoiner.urbanpulse.atmospheric.integration.IncidentAccessClient;
import com.leftjoiner.urbanpulse.atmospheric.service.AtmosphericDataService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/atmospheric-data/incidents")
public class AtmosphericDataController {
    private final IncidentAccessClient access;
    private final AtmosphericDataService service;

    @GetMapping("/{incidentId}")
    public ResponseEntity<AtmosphericDataResponse> get(
            @PathVariable String incidentId,
            @RequestHeader(name = HttpHeaders.AUTHORIZATION, required = false) String authorization) {
        UUID id = parseId(incidentId);
        access.requireAccess(id, authorization);
        var data = service.findByIncidentId(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(data);
    }

    private UUID parseId(String value) {
        try {
            UUID id = UUID.fromString(value);
            if (id.toString().equalsIgnoreCase(value)) {
                return id;
            }
        } catch (IllegalArgumentException ignored) {
            // Reject invalid and abbreviated UUIDs with the same response.
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }
}
