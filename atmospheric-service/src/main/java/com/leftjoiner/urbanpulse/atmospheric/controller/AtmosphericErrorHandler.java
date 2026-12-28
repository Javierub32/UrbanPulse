package com.leftjoiner.urbanpulse.atmospheric.controller;

import org.springframework.dao.DataAccessException;
import org.springframework.http.*;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

@RestControllerAdvice(assignableTypes = AtmosphericDataController.class)
public class AtmosphericErrorHandler {
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ProblemDetail> handle(ResponseStatusException error) {
        return problem(error.getStatusCode());
    }

    @ExceptionHandler({DataAccessException.class, CannotCreateTransactionException.class})
    public ResponseEntity<ProblemDetail> databaseUnavailable() {
        return problem(HttpStatus.SERVICE_UNAVAILABLE);
    }

    private ResponseEntity<ProblemDetail> problem(HttpStatusCode status) {
        String detail = switch (status.value()) {
            case 400 -> "El identificador debe ser un UUID válido.";
            case 401 -> "Se requiere un token válido.";
            case 403 -> "Acceso denegado.";
            case 404 -> "Recurso no encontrado o no accesible.";
            default -> "Servicio temporalmente no disponible.";
        };
        var response = ResponseEntity.status(status).cacheControl(CacheControl.noStore());
        if (status.value() == 401) {
            response.header(HttpHeaders.WWW_AUTHENTICATE, "Bearer");
        }
        return response.body(ProblemDetail.forStatusAndDetail(status, detail));
    }
}
