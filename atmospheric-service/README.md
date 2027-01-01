# Servicio atmosférico de UrbanPulse

Consulta la precipitación, PM2.5, PM10 y NO₂ de una incidencia por su UUID. El servicio obtiene las lecturas de Open-Meteo en segundo plano y las guarda en su propio PostgreSQL.

**Sin RabbitMQ, las incidencias nuevas aún no generan solicitudes atmosféricas automáticamente.** Para probar el flujo completo, sigue el apartado [Preparar una solicitud](#preparar-una-solicitud).

## Arranque con Docker

Usa Docker Desktop y ejecuta los comandos desde `atmospheric-service/`. Esta guía reserva el puerto 8081 para Expo y publica la API atmosférica en el **8082**.

1. Si no tienes `.env`, copia la [plantilla](.env.example) con `Copy-Item .env.example .env` y rellena `ATMOSPHERIC_DB_PASSWORD`. Si ya existe, conserva la contraseña.
2. En `.env`, cambia `ATMOSPHERIC_API_PORT=8081` por `ATMOSPHERIC_API_PORT=8082`.
3. Arranca la API y PostgreSQL y comprueba que responden.

```powershell
docker compose up -d --build --wait
docker compose ps
curl.exe http://localhost:8082/api/health
```

Ambos contenedores deben aparecer como `healthy` y la API debe devolver `{"status":"UP"}`. PostgreSQL queda disponible en `localhost:5433`. Para detener ambos servicios y conservar los datos, usa `docker compose stop`.

## Conectar con Expo

Arranca la [API de incidencias](../README.md) en el puerto 8080. En `frontend/.env.local` añade esta línea y ejecuta `npx expo start --web --port 8081` desde `frontend/`.

```dotenv
EXPO_PUBLIC_ATMOSPHERIC_API_URL=http://localhost:8082
```

En desarrollo, Expo carga primero la incidencia y después sus lecturas. Si la segunda petición falla o supera los seis segundos, la incidencia sigue visible y puedes reintentar. En producción o sin esta variable, Expo usa los datos incluidos en la incidencia.

## Consulta por incidencia

```http
GET http://localhost:8082/api/atmospheric-data/incidents/{incidentId}
Authorization: Bearer <token de UrbanPulse>
```

Sustituye `{incidentId}` por el UUID del aviso. El servicio comprueba los permisos con Incidencias y lee su propia base. El GET no inicia una descarga de Open-Meteo.

Una respuesta `200` incluye `incidentId`, `status` y `atmosphericData`. Cada lectura contiene `key`, `value` (texto), `unit`, `source` y `observedAt` (UTC).

| Estado | Significado |
|---|---|
| `PENDING` | Solicitud registrada, pendiente de procesamiento |
| `PARTIAL` | Hay algunas lecturas |
| `COMPLETE` | Están disponibles las cuatro variables |
| `UNAVAILABLE` | Se agotaron los intentos sin lecturas válidas |

**Errores HTTP** · `400` UUID inválido · `401` token ausente o inválido · `403` rol sin permiso · `404` aviso inaccesible, inexistente o sin solicitud local · `503` fallo al comprobar permisos o consultar PostgreSQL.

## Preparar una solicitud

En desarrollo, copia el UUID, las coordenadas y `registeredAt` de la respuesta de Incidencias. Abre PostgreSQL con `docker compose exec atmospheric-db psql -U atmospheric -d atmospheric` y sustituye los marcadores por los valores del aviso. Usa la fecha en UTC con sufijo `Z`.

```sql
INSERT INTO atmospheric_request (incident_id, latitude, longitude, registered_at)
VALUES ('<UUID>', <latitud>, <longitud>, '<fecha UTC>')
ON CONFLICT (incident_id) DO NOTHING;
```

Sal con `\q`. El servicio procesa hasta 25 solicitudes al arrancar y cada 30 minutos. Para adelantar el siguiente ciclo, ejecuta `docker compose restart atmospheric-api`. Puedes ajustar el intervalo y el lote en `.env` con `ATMOSPHERIC_SYNC_DELAY` y `ATMOSPHERIC_SYNC_BATCH_SIZE`.

Se usa la hora UTC más cercana. A las 15:30 se eligen las 16:00 y se espera hasta esa hora. La precipitación corresponde a los 60 minutos anteriores. Los fallos de conexión conservan las lecturas y no consumen los tres intentos previstos para respuestas incompletas.

Fuentes · [Open-Meteo Weather](https://open-meteo.com/en/docs) y [Open-Meteo Air Quality / CAMS ENSEMBLE](https://open-meteo.com/en/docs/air-quality-api).

## Pruebas y desarrollo local

Con JDK 17 y PostgreSQL de desarrollo en marcha, ejecuta las pruebas desde PowerShell. La variable activa las pruebas de persistencia, que revierten sus cambios al terminar.

```powershell
$env:ATMOSPHERIC_DB_TEST = 'true'
try { .\mvnw.cmd verify } finally { Remove-Item Env:ATMOSPHERIC_DB_TEST }
```

Para depurar en VS Code, detén solo la API con `docker compose stop atmospheric-api` y ejecuta `.\mvnw.cmd spring-boot:run "-Dspring-boot.run.arguments=--server.port=8082"`. Así mantienes la URL configurada en Expo y la misma base de datos.
