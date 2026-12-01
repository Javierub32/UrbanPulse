# Revisión inicial de incidencias

La cola del operador contiene incidencias con estado `REPORTED`. Solo un operador autenticado puede consultar la cola o ejecutar acciones de revisión. El detalle se consulta mediante la API de incidencias existente.

- `GET /api/operator/reviews?page=0&size=20`: cola paginada, de la más antigua a la más reciente (máximo 100 por página).
- `POST /api/operator/reviews/{id}/edit`: actualiza `category`, `priority`, `latitude` y `longitude`. Si cambia la ubicación, se eliminan la dirección y las zonas anteriores para evitar incoherencias.
- `POST /api/operator/reviews/{id}/validate`: pasa a `VALIDATED`.
- `POST /api/operator/reviews/{id}/reject`: pasa a `REJECTED` y requiere `{ "reason": "..." }`.
- `POST /api/operator/reviews/{id}/request-information`: registra `{ "reason": "..." }` en el historial y conserva `REPORTED`.

El ciudadano titular puede consultar la solicitud pendiente en `GET /api/incidents/{id}/information-request` y contestar en `POST /api/incidents/{id}/information-request/response` con `{ "requestId": "...", "response": "..." }`. Envía el ID devuelto al consultar la solicitud. Si esa solicitud ya no está pendiente, la API devuelve 409 y el ciudadano puede actualizar la pregunta antes de responder.

Las operaciones se serializan por incidencia mediante un bloqueo de base de datos. Validar, rechazar, solicitar información y responder devuelven 409 si la incidencia ya no está en `REPORTED`. Los cambios de estado y las solicitudes guardan actor, fecha, estado anterior y posterior, y motivo si corresponde. La migración V6 permite que el historial previo a una asignación no tenga técnico asignado.

Las ediciones con cambios registran al operador, la fecha y los campos modificados en el historial. El nombre del autor se muestra a los operadores. Guardar sin modificar campos no crea una entrada.

Para retirar trabajo activo desde **Asignaciones**, el operador confirma un motivo. La app envía `{ "assignmentId": "...", "reason": "..." }` a `POST /api/operator/assignments/{id}/withdraw`, donde `id` es el de la incidencia. Si la asignación indicada ya no es la activa, la API devuelve 409 y conserva la asignación vigente.
