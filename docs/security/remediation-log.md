# Registro de remediación de seguridad · Fase 1

Fuente de contexto [Auditoría inicial](initial-security-audit.md).

| Hallazgo | Confirmado por lectura del código anterior al cambio | Implementado |
| --- | --- | --- |
| H1 | Vite escuchaba en todas las interfaces, arrancaba el backend automáticamente y SQLite, blobs y secretos quedaban bajo `.data/` en el checkout. La exclusión solo afectaba el watcher. La entrega HTTP de archivos privados sigue sin comprobarse. | Loopback para desarrollo y preview. Backend de desarrollo optativo con `HEXP_DEV_ONLINE=1` y persistencia en un directorio hermano. Se rechazan un enlace simbólico en el destino o un solapamiento con las raíces configuradas. Se aplican `server.fs` estricto y un filtro de rutas privadas delante de los archivos estáticos. |
| H3 | Node y la inicialización de servicios del Worker compartían un lote con diez `DROP TABLE IF EXISTS`. La configuración incluía dominios y un ID D1 reales. | Se retiraron los `DROP` y el lote compartido acepta únicamente sentencias individuales `CREATE TABLE/INDEX IF NOT EXISTS`. La plantilla de Wrangler usa marcadores para la cuenta y D1, carece de rutas activas y deshabilita `workers.dev` y las URLs de preview. La comparación con el inventario y el respaldo son pasos operativos. |
| M5 | Node usaba `listen(port)` sobre HTTP. El mensaje de arranque mencionaba `localhost` sin limitar la interfaz de escucha. | Node fija IPv4 loopback y comprueba el `Host` y los orígenes presentes para HTTP y upgrades WebSocket. Una URL de red requiere HTTPS. El modo LAN previsto conserva Node en loopback y termina TLS en un proxy local. |

## Regresiones preparadas

- `private-files.test.ts` usa la configuración Vite y un cliente y backend sintéticos. Cubre el bind, la carga del cliente, la API optativa, la ubicación de los datos y el bloqueo de archivos privados del checkout y de `public/`, incluidas variantes codificada y absoluta.
- `service-bootstrap.test.ts` inicia el backend Node con SQLite temporal y pasa una primera solicitud por el Worker con un binding D1 simulado sobre SQLite en memoria. Comprueba filas de las diez tablas, un índice legado, creación del esquema vigente e inicialización única en ese isolate. Además comprueba los marcadores y la ausencia de rutas activas en la plantilla Wrangler.
- `listener.test.ts` comprueba la configuración local y para proxy TLS, los hosts y orígenes aceptados, el rechazo de HTTP para una URL de red y que las cabeceras reenviadas no sustituyan `Host` ni `Origin`.

## Verificación efectuada y riesgos residuales

Se revisaron estáticamente los puntos de entrada, el esquema de servicios y los destinos de la plantilla. Se comprobó que el informe original conserva su SHA-256. Las regresiones quedaron escritas y sin ejecutar. Quedan pendientes el chequeo de tipos, las pruebas con Vite y SQLite, la validación con D1 real en un entorno aislado, el control previo con inventario y la prueba HTTPS/WSS en dos equipos. [Plan de verificación](remediation-plan.md#verificación-pendiente-con-autorización)

- **H1.** Una personalización que introduzca datos en salidas públicas, alias o enlaces adicionales requiere revisar esas rutas y el artefacto de salida. Los datos preexistentes conservan su ubicación y pudo haber exposición antes del cambio.
- **H3.** El arranque aún puede crear tablas e índices en el destino configurado. La titularidad de un binding real, los respaldos y la recuperación dependen de la revisión de cada entorno. Los datos ya borrados requieren restauración desde un respaldo.
- **M5.** El tramo proxy–Node es HTTP local y confía en los procesos de la misma máquina. Los clientes sin `Origin` siguen admitidos con un `Host` permitido. La protección en red depende del certificado, del proxy, del firewall y de mantener Node en loopback.

## Remediación de avisos de dependencias

El `npm audit` aportado identifica `vite@8.3.4` dentro del rango crítico de GHSA-p4f5-76q4-ffq7 y `ws@8.22.0` dentro del rango alto de GHSA-37g9-w4hg-h9qr. El diff generado fija `vite@8.3.7` como dependencia de desarrollo y `ws@8.23.0` como dependencia de producción, conservando los rangos con `^`. Los cambios de versión transitivos corresponden a los requisitos nuevos de PostCSS y Rolldown en Vite. [Auditoría inicial de npm](npm-audit.json)

Se revisó el diff y se confrontaron los 27 tarballs nuevos o modificados con el registro oficial. `npm ci` instaló 71 paquetes en una copia aislada con los scripts deshabilitados y `npm audit --json` devolvió cero avisos. El checkout conserva su instalación anterior. No se ejecutaron pruebas ni servidores. Recomiendo autorizar el chequeo de tipos y las regresiones dirigidas en un entorno aislado. [Auditoría posterior](npm-audit-after.json) · [Procedimiento y propuesta de pruebas](dependency-audit.md#propuesta-para-validar-después-de-la-actualización)

## Piloto multijugador local 0.2

El trabajo en `feature/local-multiplayer` limita la admisión previa al saludo, revoca espectadores y sesiones de invitado, aplica límites HTTP por bytes y restringe el origen del piloto a la URL configurada. El flujo local excluye cuentas externas, chat libre, notificaciones y repeticiones públicas. Los resultados de la integración, los builds y los riesgos residuales se registraron en el [informe del piloto 0.2](local-multiplayer-validation.md). La [guía de arranque](../online/local-multiplayer.md) documenta SSH y el diseño pendiente de autorización para LAN.
