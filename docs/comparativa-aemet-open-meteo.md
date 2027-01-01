# AEMET y Open-Meteo para UrbanPulse

**Informe de decisión · Málaga · Tarea 1**

**Decisión del equipo.** Usar únicamente Open-Meteo para las cuatro variables. La [issue #64](https://github.com/Javierub32/UrbanPulse/issues/64) recoge el alcance vigente. La evaluación de AEMET que sigue se conserva como antecedente.

**Recomendación inicial descartada.** Probar AEMET como fuente principal de precipitación y mantener Open-Meteo con CAMS para PM2.5, PM10 y NO₂. Así se respeta la preferencia del profesor y se conservan las cuatro variables de la [integración actual](atmospheric-data.md). Si se exige un solo proveedor con esas cuatro variables, elegir Open-Meteo. Si se exige exclusivamente AEMET, acordar primero el alcance de la calidad del aire.

Esta recomendación se basa en documentación pública. Queda pendiente validar la descarga de AEMET con clave y comprobar la cobertura efectiva en Málaga.

## 1. Qué necesita la aplicación

Una incidencia registrada a las 14:32 UTC debe poder consultarse al día siguiente con los datos que le correspondían entonces. Según el criterio actual, se busca la última marca horaria que no supere las 14:32. Hay que conservar la fuente, el lugar, la unidad y el intervalo de cada dato. La precipitación acumulada durante una hora y la concentración de partículas en un instante describen fenómenos distintos.

## 2. Comparación de los productos relevantes

| Criterio | AEMET OpenData | Open-Meteo |
|---|---|---|
| Qué aporta | Observaciones de estaciones identificables del organismo meteorológico estatal español | Acceso uniforme por coordenadas a modelos meteorológicos y de calidad del aire |
| Lugar | Se elige una estación y se comprueba su distancia al aviso | Se solicita latitud y longitud. El resultado representa una celda del modelo |
| Precipitación | Observación de estación cuando esté disponible. Verificar unidad y periodo en los metadatos | La variable horaria `precipitation` acumula los mm de la hora precedente |
| PM2.5, PM10 y NO₂ | Hay contaminación de fondo. No se ha acreditado cobertura urbana horaria conjunta para Málaga | Las tres variables están disponibles en µg/m³. CAMS europeo tiene una resolución aproximada de 11 km |
| Recuperar datos con retraso | Observación convencional reciente de las últimas 12 horas. Hay otros productos climatológicos, pero un total diario no reconstruye una hora | Los servicios meteorológico y de aire admiten hasta 92 días previos con `past_days`. La disponibilidad depende del modelo y variable |
| Acceso | Clave de AEMET en cabecera, petición inicial y descarga de la URL devuelta | Sin clave en el acceso gratuito no comercial. Meteorología y aire se consultan en endpoints distintos |
| Límites publicados | Las FAQ indican 40 conexiones por minuto y usuario, además de un límite global. Comprobar condiciones vigentes y gestionar HTTP 429 | El acceso gratuito exige menos de 600 llamadas por minuto, 5.000 por hora y 10.000 por día |
| Trabajo para el equipo | Nuevo cliente, gestión de clave, selección de estaciones y almacenamiento periódico | Ya hay cliente, pruebas y documentación en el backend. Hay que adaptarlos al microservicio |

Fuentes de la comparativa: [especificación AEMET](https://opendata.aemet.es/AEMET_OpenData_specification.json), [FAQ AEMET](https://opendata.aemet.es/centrodedescargas/docs/FAQs170621.pdf), [meteorología Open-Meteo](https://open-meteo.com/en/docs), [aire y CAMS](https://open-meteo.com/en/docs/air-quality-api), [histórico meteorológico](https://open-meteo.com/en/docs/historical-weather-api) y [condiciones de acceso](https://open-meteo.com/en/terms).

## 3. Qué significa para una incidencia en Málaga

**Lluvia.** Ante una calle inundada, AEMET permite indicar en qué estación se registró la precipitación. Una tormenta localizada puede dejar la calle anegada y poca lluvia en la estación. Mostrar su nombre, distancia y hora ayuda al usuario a interpretar la lectura. Open-Meteo ofrece una estimación para la zona de la incidencia incluso si no hay una estación cercana. Ninguno garantiza la lluvia exacta sobre esa calle.

**Aire.** La [red de contaminación de fondo de AEMET](https://www.aemet.es/es/eltiempo/observacion/contaminacionfondo) estudia, entre otros fenómenos, el [transporte de contaminantes a larga distancia](https://www.aemet.es/es/eltiempo/observacion/contaminacionfondo/ayuda). Una estación de fondo distante podría resultar poco representativa del tráfico urbano. CAMS europeo proporciona las tres variables solicitadas, aunque dos calles distintas pueden compartir la misma estimación. La interfaz debe identificarla como estimación de zona.

**Consulta tardía.** Si el lunes se guardó una observación de AEMET, el viernes puede consultarse en PostgreSQL. Si el servicio estuvo apagado todo el lunes, el producto reciente ya no permite recuperar esa hora el viernes. Open-Meteo permite solicitarla retrospectivamente dentro de su cobertura. Si se usa para cubrir ese hueco, hay que identificar el cambio de fuente y de método.

## 4. Alternativas y decisión

| Opción | Cuándo conviene | Coste o riesgo principal |
|---|---|---|
| Solo AEMET | Prima trabajar con estaciones oficiales y el grupo acepta limitar las variables a las verificadas | Se podría perder parte del detalle de calidad del aire |
| Solo Open-Meteo | Se necesita un único proveedor, las cuatro variables y poco tiempo de adaptación | Se renuncia a la observación directa de AEMET y hay que justificarlo al profesor |
| AEMET para lluvia y Open-Meteo para aire | Se mantienen los requisitos actuales y la preferencia por AEMET | Dos clientes, dos políticas de errores y atribución por variable |

La opción mixta reparte responsabilidades. Inicialmente no hace falta consultar la lluvia a ambos proveedores. Añadir una sustitución automática solo si el equipo decide que es preferible mostrar una estimación antes que dejar un hueco.

## 5. Integración y prueba antes de decidir

1. Solicitar una [clave de AEMET](https://opendata.aemet.es/centrodedescargas/inicio). Guardarla en `AEMET_API_KEY` fuera de Git y del frontend.
2. Consultar `GET /api/observacion/convencional/todas` y descargar el recurso de `datos`. Revisar `metadatos`. Para una estación concreta existe `GET /api/observacion/convencional/datos/estacion/{idema}`.
3. Elegir tres ubicaciones representativas de Málaga y una hora reciente común. Registrar estación, distancia, hora, unidad, acumulación y ausencias. Comparar con las celdas que devuelve Open-Meteo para esas coordenadas. Una diferencia de valor por sí sola no determina qué producto es más exacto.
4. Probar una incidencia con más de 12 horas de retraso y otra sin estación válida. Acordar con el grupo distancia y antigüedad máximas. Una lectura ausente nunca se convierte en cero.
5. Si la cobertura es suficiente, programar la descarga de AEMET cada 30 minutos como intervalo inicial. Son 48 ciclos diarios y unas 96 peticiones para un producto conjunto de dos pasos, sin contar metadatos ni reintentos. Guardar una sola lectura por fuente, estación, variable y hora.
6. Recibir incidencias por RabbitMQ y confirmar tras guardarlas en PostgreSQL. Asociar las lecturas en local. Usar un circuito de protección independiente para cada proveedor para que el fallo de uno permita seguir obteniendo el resto. Ver el [diseño del microservicio](adr/0010-servicio-atmosferico.md).
7. Mostrar procedencia y hora por variable. Revisar las [condiciones de AEMET](https://www.aemet.es/es/nota_legal) y acreditar Open-Meteo y CAMS ENSEMBLE según la [documentación de calidad del aire](https://open-meteo.com/en/docs/air-quality-api).

**Criterio de aceptación.** Adoptar AEMET para precipitación si la prueba identifica estaciones representativas y permite interpretar inequívocamente las lecturas horarias. Si falla, documentar las ubicaciones, horas y carencias observadas para justificar al profesor el uso de Open-Meteo.
