# Atmospheric Service · Desarrollo local

Ejecuta los comandos de PowerShell desde `atmospheric-service/` en VS Code, con Docker Desktop y JDK 17. El directorio de trabajo importa porque Spring y Compose leen el archivo local `.env`.

## Preparar PostgreSQL

Solo en una instalación nueva, copia la plantilla y rellena la contraseña antes de arrancar. Si ya existe `.env`, conserva su contenido.

```powershell
if (!(Test-Path .env)) {
    $password = [Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
    (Get-Content .env.example -Raw).TrimEnd() + $password | Set-Content .env -Encoding ascii
}
docker compose up -d --wait
docker compose ps
```

El ejemplo de generación de contraseña usa PowerShell 7.2 o posterior. El puerto local predeterminado es 5433. PostgreSQL inicializa usuario y contraseña al crear el volumen. Editar el archivo después no cambia el usuario ya creado.

## Crear y validar el esquema

```powershell
.\mvnw.cmd spring-boot:run
```

Flyway ejecuta las migraciones nuevas de `src/main/resources/db/migration` al arrancar. Hibernate valida que las entidades coincidan con el esquema. Añade V2 para futuros cambios y conserva V1 una vez aplicada.

En otra terminal del mismo directorio:

```powershell
curl.exe http://localhost:8081/api/health
docker compose exec -T atmospheric-db psql -U atmospheric -d atmospheric -c "SELECT * FROM atmospheric_request;"
```

Los comandos usan el usuario y la base de la plantilla. En una instalación nueva, la tabla de solicitudes está vacía. Las coordenadas de la solicitud indican el lugar del aviso. Las de la lectura corresponden a la celda de Open-Meteo. Los instantes se guardan con zona horaria. El endpoint de salud solo confirma que responde HTTP.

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

## Pruebas y parada

```powershell
$env:ATMOSPHERIC_DB_TEST = 'true'
.\mvnw.cmd clean verify
Remove-Item Env:ATMOSPHERIC_DB_TEST
```

Activa esta prueba solo contra la base local de desarrollo. Flyway aplica las migraciones pendientes y la transacción de prueba revierte las filas temporales. Sin la variable se ejecuta la prueba web y se omite la de persistencia.

Detén la API con Ctrl+C. Usa `docker compose stop` para parar PostgreSQL y `docker compose up -d --wait` para recuperarlo. El volumen conserva las filas. Evita `down -v` si quieres mantener los datos.
