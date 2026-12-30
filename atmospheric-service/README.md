# Atmospheric Service · Desarrollo local

Ejecuta los comandos desde `atmospheric-service/` en VS Code. Para el despliegue completo basta con Docker Desktop en modo Linux y Compose v2 o posterior. Solo necesitas JDK 17 local si ejecutas Maven desde Windows.

## Preparar la configuración

Solo en una instalación nueva, copia la plantilla y rellena la contraseña antes de arrancar. Si ya existe `.env`, conserva su contenido.

```powershell
if (!(Test-Path .env)) {
    $password = [Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
    (Get-Content .env.example) -replace '^ATMOSPHERIC_DB_PASSWORD=$', "ATMOSPHERIC_DB_PASSWORD=$password" | Set-Content .env -Encoding ascii
}
```

El ejemplo de generación de contraseña usa PowerShell 7.2 o posterior. El puerto local predeterminado es 5433. PostgreSQL inicializa usuario y contraseña al crear el volumen. Editar el archivo después no cambia el usuario ya creado.

## Arrancar los dos contenedores

Detén primero cualquier API local que esté usando el puerto 8081. El primer arranque descarga las imágenes y las dependencias de Maven.

```powershell
docker compose up --build -d --wait
docker compose ps
docker compose logs -f atmospheric-api
```

Compose espera a que PostgreSQL acepte conexiones TCP. Al iniciar la API, Flyway aplica las migraciones y Hibernate valida el esquema. Docker comprueba `GET /api/health`. Este endpoint no verifica la disponibilidad de Incidencias ni de Open-Meteo.

| Servicio | Desde Windows | Desde la red de Compose |
|---|---|---|
| atmospheric-api | http://localhost:8081 | http://atmospheric-api:8081 |
| atmospheric-db | 127.0.0.1:5433 | atmospheric-db:5432 |
| Incidencias (externa) | http://localhost:8080 | http://host.docker.internal:8080 |

En `.env`, `ATMOSPHERIC_API_PORT` y `ATMOSPHERIC_DB_PORT` cambian únicamente los puertos publicados. La API y la base se publican en la interfaz local. Para probar Expo desde un móvil, configura `ATMOSPHERIC_API_BIND` con la IP de tu equipo en una red de confianza y usa esa IP en la app. Mantén PostgreSQL en la interfaz local.

La API del contenedor usa `DOCKER_INCIDENTS_BASE_URL` para comprobar permisos. El backend principal debe estar accesible desde Docker por ese origen al consultar una incidencia. Las llamadas a Open-Meteo están activadas por defecto si existen solicitudes elegibles. Para desactivarlas configura `ATMOSPHERIC_SYNC_ENABLED=false`. Tras editar `.env`, vuelve a ejecutar `docker compose up -d --wait` para recrear los servicios afectados.

Para retirar los contenedores conservando los datos, usa `docker compose down`. El nombre del volumen está fijado a `atmospheric-service_atmospheric-data`. Al unificar Compose en este equipo, conserva ese nombre, PostgreSQL 17 y las mismas credenciales. Detén el Compose anterior antes de arrancar el conjunto para evitar que dos instancias de PostgreSQL escriban en el mismo volumen. En otro equipo, Flyway crea el esquema y los datos locales requieren una copia de seguridad y restauración si se quieren trasladar.

## Alternativa de desarrollo con Java en VS Code

Si prefieres depurar Java localmente, deja solo PostgreSQL en Docker.

```powershell
docker compose stop atmospheric-api
docker compose up -d --wait atmospheric-db
.\mvnw.cmd spring-boot:run
```

La ejecución local lee `.env` desde el directorio de trabajo y usa `INCIDENTS_BASE_URL`. Para cambios de esquema añade una nueva migración en `src/main/resources/db/migration` y conserva las versiones aplicadas.

En otra terminal del mismo directorio:

```powershell
curl.exe http://localhost:8081/api/health
docker compose exec -T atmospheric-db psql -U atmospheric -d atmospheric -c "SELECT * FROM atmospheric_request;"
```

Los comandos usan el usuario y la base de la plantilla. En una instalación nueva, la tabla de solicitudes está vacía. Las coordenadas de la solicitud indican el lugar del aviso. Las de la lectura corresponden a la celda de Open-Meteo. Los instantes se guardan con zona horaria. El endpoint de salud solo confirma que responde HTTP.

## Conexiones y acceso desde Expo web

HikariCP espera hasta 3000 ms para obtener una conexión de PostgreSQL. Puedes ajustar
`ATMOSPHERIC_DB_CONNECTION_TIMEOUT_MS` en `.env` a un valor superior a los 1000 ms
de validación. La comprobación de permisos en Incidencias tiene su propio timeout.
La duración total de la petición puede superar la espera del grupo de conexiones.

`ATMOSPHERIC_CORS_ALLOWED_ORIGINS` admite orígenes exactos separados por comas,
sin comodines. Por defecto permite `http://localhost:8081,http://localhost:8082`.
Usa solo los orígenes de confianza del despliegue. Un valor vacío desactiva el
acceso entre orígenes. Spring responde a la comprobación previa OPTIONS para GET
en `/api/atmospheric-data/incidents/{incidentId}`. El GET sigue exigiendo token.

Si la API atmosférica ocupa 8081 y Expo web usa 8082, añade el origen de Expo
también a `URBANPULSE_CORS_ALLOWED_ORIGINS` del backend principal para la primera
petición. Otra opción es publicar la API atmosférica en otro puerto mediante
`ATMOSPHERIC_API_PORT` y mantener Expo en 8081. Tras cambiar variables de Docker
ejecuta `docker compose up -d --wait`.

## Consulta por incidencia

`GET /api/atmospheric-data/incidents/{incidentId}` recibe un UUID y la cabecera
`Authorization: Bearer <token>` del inicio de sesión de UrbanPulse. No necesita cuerpo.
En Postman selecciona GET, usa la URL de abajo y configura Authorization → Bearer Token.
Sustituye el UUID por uno accesible para tu usuario. El siguiente ejemplo es ilustrativo.

```http
GET http://localhost:8081/api/atmospheric-data/incidents/550e8400-e29b-41d4-a716-446655440000
```

```json
{
  "incidentId": "550e8400-e29b-41d4-a716-446655440000",
  "status": "PARTIAL",
  "atmosphericData": [
    {"key":"precipitation","value":"0.0","unit":"mm","source":"Open-Meteo","observedAt":"2026-12-15T14:00:00Z"}
  ]
}
```

El estado procede de la solicitud local. `PENDING` indica que espera procesamiento,
`PARTIAL` incluye las lecturas disponibles, `COMPLETE` indica que se completó el
procesamiento y `UNAVAILABLE` indica ausencia de datos válidos. Sin lecturas se
devuelve `[]`. El valor es texto para mantener el contrato de Expo. Cero es un dato válido.

| HTTP | Interpretación |
|---|---|
| 200 | Solicitud encontrada, incluso si sigue pendiente |
| 400 | UUID mal formado |
| 401 | Falta el token o Incidencias lo rechaza |
| 403 | El rol carece de permiso |
| 404 | Incidencia inexistente, inaccesible o sin solicitud local |
| 503 | No se pudo comprobar el acceso o consultar la base local |

Los errores previstos usan `application/problem+json`. Una base recién creada sin
solicitudes devuelve 404 para un UUID autorizado. Para obtener 200 en desarrollo,
prepara manualmente una solicitud local con el mismo UUID que la incidencia.

### Comprobación de acceso

Antes de consultar PostgreSQL, el servicio reenvía el token a
`GET /api/incidents/{incidentId}` y exige un 200. La API de incidencias comprueba
propiedad, asignación y rol. Se descarta el cuerpo. El cliente no sigue redirecciones.
Esto añade una llamada al detalle por consulta. Si en la integración grupal se
acuerda una comprobación más ligera, se puede sustituir `IncidentAccessClient`.

Configura `INCIDENTS_BASE_URL` con el origen de confianza de la API de incidencias
(por defecto `http://localhost:8080`, sin ruta). Usa HTTPS fuera del desarrollo local.
`INCIDENTS_TIMEOUT` limita la espera (por defecto `2s`). El endpoint de salud
permanece independiente. No se contacta con Open-Meteo durante la lectura.

## Actualización automática con Open-Meteo

Al arrancar, Spring busca hasta 25 solicitudes pendientes o parciales y vuelve a
ejecutar la tarea 30 minutos después de terminar cada ciclo. Las solicitudes sin
intentos tienen prioridad y después se procesan las menos recientes. Sin solicitudes
no hay llamadas externas. La creación automática de solicitudes queda pendiente
de RabbitMQ. El GET de consulta nunca dispara descargas.

| Variable en .env | Valor inicial | Uso |
|---|---|---|
| ATMOSPHERIC_SYNC_ENABLED | true | Desactivar con false para trabajar sin tráfico externo |
| ATMOSPHERIC_SYNC_DELAY | 30m | Espera entre ciclos, por ejemplo 1m en desarrollo |
| ATMOSPHERIC_SYNC_BATCH_SIZE | 25 | Máximo de solicitudes por ciclo |
| OPEN_METEO_CONNECT_TIMEOUT | 2s | Tiempo máximo para conectar |
| OPEN_METEO_REQUEST_TIMEOUT | 4s | Tiempo máximo configurado por petición |
| OPEN_METEO_WEATHER_URL | https://api.open-meteo.com/v1/forecast | Precipitación |
| OPEN_METEO_AIR_URL | https://air-quality-api.open-meteo.com/v1/air-quality | PM2.5, PM10 y NO₂ |

Reinicia la aplicación después de modificar la configuración. Solo se envían las
coordenadas y los parámetros de consulta, sin UUID ni credenciales de UrbanPulse.
Las cuatro variables usan la hora UTC más cercana a `registeredAt`. A los
30 minutos exactos se elige la hora siguiente. La precipitación en mm es el
acumulado de los 60 minutos anteriores a esa marca. Por ejemplo, a las 15:10
se muestra la lluvia de 14:00 a 15:00. A las 15:30 se muestra la de 15:00 a
16:00, que puede incluir lluvia posterior al aviso.

| Registro UTC | Precipitación | Aire |
|---|---|---|
| 15:00 | 15:00 | 15:00 |
| 15:10 | 15:00 | 15:00 |
| 15:30 | 16:00 | 16:00 |
| 15:59 | 16:00 | 16:00 |
| 23:59 | 00:00 del día siguiente | 00:00 del día siguiente |

El primer ciclo elegible es el que comienza una vez registrada la incidencia
y alcanzada la hora elegida. Mientras tanto la solicitud no consume intentos. Cada lectura
conserva su propia marca `observedAt`, unidad, celda, momento de consulta y fuente.

- Cuatro variables guardadas dejan la solicitud en COMPLETE y fuera del lote.
- Cada ciclo con ambas respuestas procesables y menos de cuatro variables acumuladas
  suma un intento incompleto. Tras tres, se conserva PARTIAL si hay alguna lectura
  o se marca UNAVAILABLE si no hay ninguna. En ambos casos se dejan de hacer llamadas.
- Los fallos HTTP, de conexión o de análisis del JSON no consumen esos tres intentos.
  Los avisos identifican el producto y el tipo de error, por ejemplo
  `Open-Meteo air quality request failed: ConnectException`.
  Se conservan las lecturas válidas y se vuelve a intentar en ciclos posteriores.
  Un error HTTP persistente requerirá revisar la configuración o cobertura.
- Una corrección de la misma variable, fuente, incidencia y hora actualiza la fila.
  Una ausencia posterior nunca borra la lectura ya guardada.

Fuentes y atribución: [Open-Meteo Weather API](https://open-meteo.com/en/docs)
y [Open-Meteo Air Quality API / CAMS ENSEMBLE](https://open-meteo.com/en/docs/air-quality-api).
Antes de aumentar la frecuencia o el lote, revisa los [límites del proveedor](https://open-meteo.com/en/terms).

## Pruebas de Maven y parada local

```powershell
$env:ATMOSPHERIC_DB_TEST = 'true'
.\mvnw.cmd clean verify
Remove-Item Env:ATMOSPHERIC_DB_TEST
```

Activa las pruebas de PostgreSQL solo contra la base local de desarrollo. Flyway aplica las migraciones pendientes y las transacciones de prueba revierten las filas temporales. Sin la variable se omiten las pruebas de persistencia. Las pruebas de sincronización usan un servidor HTTP local simulado y el planificador automático está desactivado durante las pruebas de base de datos.

Detén la API con Ctrl+C. Usa `docker compose stop` para parar PostgreSQL y `docker compose up -d --wait` para recuperarlo. El volumen conserva las filas. Evita `down -v` si quieres mantener los datos.
