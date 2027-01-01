# ADR 0010: Servicio atmosférico y composición de API en Expo

## Estado

Proposed. Implementado en desarrollo y pendiente de revisión por el equipo.

## Contexto

La integración original consulta Open-Meteo al registrar una incidencia. Las lecturas pueden llegar más tarde y su ausencia no debe impedir consultar el aviso. La [ADR 0007](0007-microservicios-propuesta.md) contempla extraer capacidades de forma gradual.

## Opciones consideradas

1. Mantener la consulta y el almacenamiento en la API de incidencias.
2. Separar las lecturas y agregar las respuestas en la API de incidencias.
3. Separar las lecturas y permitir que Expo las cargue después de mostrar la incidencia.

## Decisión

Aplicar la tercera opción en desarrollo. Una tarea programada de Spring Boot consulta Open-Meteo y guarda las lecturas en el PostgreSQL propio del servicio atmosférico. Docker Compose ejecuta ambos componentes. Cada API accede únicamente a su base.

Expo obtiene el detalle de Incidencias y usa el UUID devuelto para consultar Atmósfera. El servicio atmosférico comprueba el acceso mediante la API de incidencias con el token del usuario. Así se mantienen las reglas de autorización en un único lugar.

## Consecuencias

- Expo puede mostrar la incidencia mientras espera las lecturas y reintentar solo la segunda consulta.
- La autorización añade una petición HTTP. Si Incidencias no responde, Atmósfera no puede entregar las lecturas guardadas.
- En desarrollo, las solicitudes se registran manualmente hasta integrar los eventos de RabbitMQ. La transición de producción y la retirada del flujo anterior quedan pendientes de la integración conjunta.
