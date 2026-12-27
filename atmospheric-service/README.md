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

## Pruebas y parada

```powershell
$env:ATMOSPHERIC_DB_TEST = 'true'
.\mvnw.cmd clean verify
Remove-Item Env:ATMOSPHERIC_DB_TEST
```

Activa esta prueba solo contra la base local de desarrollo. Flyway aplica las migraciones pendientes y la transacción de prueba revierte las filas temporales. Sin la variable se ejecuta la prueba web y se omite la de persistencia.

Detén la API con Ctrl+C. Usa `docker compose stop` para parar PostgreSQL y `docker compose up -d --wait` para recuperarlo. El volumen conserva las filas. Evita `down -v` si quieres mantener los datos.
