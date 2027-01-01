package com.leftjoiner.urbanpulse.atmospheric.integration;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.UUID;

@Component
public class IncidentAccessClient {
    private final HttpClient client;
    private final URI baseUrl;
    private final Duration timeout;

    public IncidentAccessClient(@Value("${incidents.base-url}") URI baseUrl,
                                @Value("${incidents.timeout}") Duration timeout) {
        this.baseUrl = baseUrl;
        this.timeout = timeout;
        this.client = HttpClient.newBuilder().connectTimeout(timeout)
                .followRedirects(HttpClient.Redirect.NEVER).build();
    }

    public void requireAccess(UUID id, String authorization) {
        if (authorization == null || !authorization.matches("(?i)Bearer [A-Za-z0-9._~+/-]+=*")) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        // Only the incidents API knows current ownership and technician assignments.
        var request = HttpRequest.newBuilder(baseUrl.resolve("/api/incidents/" + id))
                .header("Authorization", authorization)
                .timeout(timeout).GET().build();
        int status;
        try {
            status = client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        }
        switch (status) {
            case 200 -> { }
            case 401, 403, 404 -> throw new ResponseStatusException(HttpStatus.valueOf(status));
            default -> throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        }
    }
}
