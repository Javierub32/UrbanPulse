# Microservicio atmosférico de UrbanPulse

[Issue #64](https://github.com/Javierub32/UrbanPulse/issues/64) · Rama `feat/microservice-atmospheric` · [Integración actual](atmospheric-data.md)

El equipo ha elegido Open-Meteo para precipitación y calidad del aire. La [comparativa con AEMET](comparativa-aemet-open-meteo.md) recoge las alternativas estudiadas. RabbitMQ y Circuit Breaker quedan para la integración conjunta.

## Flujo de esta entrega

1. Para las pruebas manuales, quien pruebe la app prepara en el PostgreSQL local una solicitud con el UUID, las coordenadas y la fecha `registeredAt` en UTC del aviso de prueba. El servicio arranca sin insertar ejemplos.
2. Una tarea `@Scheduled` consulta Open-Meteo para la hora UTC más cercana al registro. A las 14:10 se usan las 14:00 para lluvia y aire. Desde las 14:30 se usan las 15:00 para ambos productos y se espera a alcanzar esa hora. Se mantienen las lecturas válidas si falla una consulta y se omiten los valores ausentes.
3. El frontend pide `GET /api/incidents/{id}` y después `GET /api/atmospheric-data/incidents/{id}`. La segunda petición lee datos locales. Si falla, la incidencia sigue visible.

## Fases y comprobaciones

- [x] **1. Alcance y seguimiento.** Proveedor elegido, rama preparada e issue creada.
- [x] **2. Proyecto Maven en VS Code.** Creado `atmospheric-service/` con Java 17 y Spring Boot 4.1.1. Desde esa carpeta ejecutar `.\mvnw.cmd spring-boot:run`. Verificado `GET http://localhost:8081/api/health` con HTTP 200 y `{"status":"UP"}`.
- [x] **3. Persistencia.** Añadir PostgreSQL, JPA y Flyway. Crear migraciones para solicitudes y lecturas. Probar carga local de un UUID conocido y persistencia tras reiniciar.
- [x] **4. API de lectura.** [Contrato HTTP y autorización](../atmospheric-service/README.md#consulta-por-incidencia). Consulta local por UUID con comprobación previa de permisos en Incidencias. Pruebas automatizadas con Incidencias simulada. Validación manual pendiente.
- [x] **5. Open-Meteo y ejecución periódica.** Adaptar el cliente de #43. Solicitar precipitación en mm y PM2.5, PM10 y NO₂ en µg/m³. Guardar fuente, hora, unidad y coordenadas. Configurar intervalo y tiempos máximos. Repetir dos ciclos y comprobar unicidad por incidencia, fuente, variable y hora.
- [x] **6. Docker.** [Arranque con Docker Compose](../atmospheric-service/README.md#arrancar-los-dos-contenedores). La API en Docker y la ejecución desde VS Code usan el mismo PostgreSQL atmosférico y el volumen `atmospheric-service_atmospheric-data`.
- [x] **7. Composición en desarrollo.** Configurar la URL de la API en Expo. Verificar ambas llamadas con el mismo UUID. Mantener el flujo actual en producción hasta disponer de eventos reales. Comprobar la pantalla con la API atmosférica apagada.
- [ ] **8. Pruebas y DEMO.** Consolidar pruebas unitarias, de integración y manuales. Documentar ejecución, datos de prueba, casos parciales, fallos y atribución a Open-Meteo y CAMS ENSEMBLE.

## Composición en Expo web

1. Arranca la API de incidencias en el puerto 8080. Debe permitir el origen `http://localhost:8081`.
2. Añade `ATMOSPHERIC_API_PORT=8082` en `atmospheric-service/.env` y ejecuta `docker compose up -d --build --wait` desde esa carpeta. Solo cambia el puerto externo.
3. En `frontend/.env.local` añade `EXPO_PUBLIC_ATMOSPHERIC_API_URL=http://localhost:8082`. Usa únicamente un servidor de confianza, ya que recibe el token de sesión. Esta variable es pública.
4. Desde `frontend/` ejecuta `npx expo start --web --port 8081`. Recarga la página tras cambiar la configuración. En un teléfono físico configura ambas URL con la IP de desarrollo accesible desde el dispositivo y ajusta la dirección de escucha de Docker.
5. Abre una incidencia. En Red comprueba que la petición a Incidencias devuelve 200 y que la petición atmosférica utiliza el ID devuelto. Sin eventos, un 404 atmosférico es normal. Para ver mediciones se necesita una solicitud ya procesada para ese ID.
6. Detén solo `atmospheric-api`. Abre el detalle y comprueba que se conserva la incidencia. Arranca el servicio y pulsa Reintentar. Solo debe repetirse la consulta atmosférica.

La consulta secundaria tiene un límite de seis segundos. Puede mostrar datos pendientes, parciales, completos o no disponibles. En producción y en desarrollo sin la variable se mantienen las lecturas incluidas en la incidencia. Con la composición activa se evita mezclar esas lecturas con la respuesta del microservicio.

## Integración posterior con el grupo

Conectar los eventos reales mediante RabbitMQ compartido, añadir Circuit Breaker y comprobar el flujo desde la creación de una incidencia. Acordar la transición de los datos históricos y retirar la integración anterior cuando se valide el reemplazo. Hasta entonces, una incidencia nueva no se registra automáticamente en el microservicio.
