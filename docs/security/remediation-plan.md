# Plan de remediación de seguridad · Fase 1

La fase cubre H1, H3 y M5 del [informe inicial](initial-security-audit.md). Conserva el cliente independiente, el router compartido, SQLite y WebSockets en Node y los adaptadores Worker, D1 y Durable Objects en Cloudflare. El [registro](remediation-log.md) detalla el estado de las verificaciones.

| Hallazgo | Decisión | Criterio de aceptación |
| --- | --- | --- |
| H1 | Mantener el backend de Vite deshabilitado por defecto. Al habilitarlo, usar loopback y un directorio hermano del checkout. Restringir las raíces de archivos y denegar rutas privadas también delante de `public/` y en preview. | El cliente funciona en loopback. El arranque por defecto no crea datos ni ofrece la API. Con el backend habilitado, la API funciona y los archivos sintéticos quedan fuera de las rutas servidas, incluida la ruta de archivos absolutos de Vite. |
| H3 | Limitar la inicialización compartida a crear tablas e índices faltantes. Hacer explícita la selección de destinos Cloudflare mediante una configuración propia por entorno. | Node y la primera solicitud al Worker conservan las diez tablas legadas, sus filas y sus índices en una base sintética. La plantilla carece de destinos reales. El control operativo frena el despliegue si una cuenta, un binding o una ruta difiere del inventario aprobado. |
| M5 | Escuchar en `127.0.0.1`. Validar `Host` y los orígenes presentes en HTTP y WebSocket en la entrada de Node. Reservar HTTPS/WSS externo para un proxy en la misma máquina. | Node acepta solicitudes locales válidas y rechaza hosts y orígenes ajenos. Desde otro equipo, la conexión directa a Node falla y las sesiones y los WebSockets funcionan a través del proxy con certificado confiable. |

## Datos y destinos

- Vite crea `.hexplorers-vite-<nombre-del-checkout>` junto al checkout al activar `HEXP_DEV_ONLINE=1`. Node independiente conserva `.data/`. Si se necesita reutilizar un conjunto de desarrollo, detener ambos procesos, respaldarlo y copiarlo al destino nuevo con permisos privados. Mantener el directorio y sus respaldos fuera de `public/`, `dist/` y cualquier raíz servida. Si hay evidencia de exposición anterior, tratar las credenciales y los datos afectados mediante el proceso de respuesta a incidentes.
- Antes de usar una configuración Cloudflare, comparar la cuenta, el Worker y su namespace de salas, el nombre e ID de D1, el bucket R2 si corresponde, las rutas y `PUBLIC_URL` con el inventario aprobado. Ante discrepancias o falta de evidencia de titularidad, detener el proceso. Confirmar respaldo y restauración con una copia aislada antes de usar una base existente. Mantener cualquier futura migración de datos en un paso separado, revisado y respaldado. [Configuración de Cloudflare](../../server/cloudflare/README.md)

## LAN con HTTPS y WSS

Usar el servidor Node independiente detrás de un proxy inverso en la misma máquina. Configurar `PUBLIC_URL` con el origen HTTPS exacto, incluido el puerto si corresponde. El nombre debe resolver desde los equipos de la LAN y el certificado debe resultar confiable en sus navegadores. El proxy debe conservar el `Host` público, reenviar las actualizaciones WebSocket y enviar tráfico únicamente al upstream `127.0.0.1`. Limitar el acceso al proxy a la red prevista y exigir HTTPS en la entrada de la aplicación. Para otros frontends de confianza, `ALLOWED_ORIGINS` acepta una lista separada por comas de orígenes HTTPS completos. El uso desde el mismo origen solo requiere `PUBLIC_URL`.

## Verificación pendiente con autorización

1. Ejecutar `npm run typecheck` y `npm test -- tests/server/private-files.test.ts tests/server/service-bootstrap.test.ts tests/server/listener.test.ts tests/server/node.test.ts` con dependencias previamente revisadas, en un entorno descartable sin credenciales ni datos reales. Repetir en preview con un build sintético y revisar que el artefacto de release carezca de datos privados.
2. Probar el Worker con D1 local aislado. Sembrar las tablas legadas, solicitar `/api/config`, comprobar que el esquema vigente se crea y que las filas e índices legados persisten. Ensayar el control previo con una cuenta, un ID de D1 o una ruta fuera del inventario y verificar que la revisión se detiene antes de desplegar.
3. Comprobar la interfaz del proceso Node independiente y el acceso directo desde otro equipo. En una LAN de prueba, verificar la cadena de confianza TLS, una operación autenticada y una sala por WSS. Confirmar que HTTP externo no llega a la aplicación y que el proxy y Node rechazan hosts y orígenes inesperados donde corresponda.
