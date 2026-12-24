# Desarrollo de Hexplorers

- Mantener `security/hardening` como referencia de la 0.1 y trabajar la 0.2 en `feature/local-multiplayer`. Registrar hitos en commits pequeños. Crear tags anotados de versión tras las pruebas y la aceptación funcional. El trabajo de esta entrega es local.
- Conservar los identificadores del motor, las vistas separadas por asiento y los contratos existentes. Traducir la interfaz mediante los catálogos de `src/i18n/`.
- Instalar con `npm ci --ignore-scripts --no-audit --no-fund`. Ejecutar pruebas y builds en la copia aislada descrita en `docs/security/validation-report.md`, con entorno limpio, sin salida de red, bases sintéticas y puertos efímeros en loopback.
- Usar el servidor Node en loopback para el piloto. La exposición en LAN requiere autorización explícita, HTTPS/WSS, orígenes exactos y firewall.
- Actualizar PROGRESS.md al completar cada hito. Registrar cambios de versión en CHANGELOG.md.
- Leer solo las secciones y archivos necesarios para la tarea. Acotar las búsquedas y sus resultados, y evitar lecturas repetidas.
- Ejecutar primero las pruebas dirigidas. Reservar la suite completa para los hitos de validación que la requieran.
- Responder de forma concisa, con resultados, verificaciones pendientes y el próximo paso.

## Ciclo local

- Ejecutar `scripts/local/start.sh [solo|multiplayer]` y consultar o detener ese modo con `status.sh` y `stop.sh` del mismo directorio. Los puertos son `127.0.0.1:4173` y `127.0.0.1:8787`.
- Usar `scripts/local/build.sh [solo|multiplayer]` para compilar por separado y `scripts/local/test.sh tests/server/listener.test.ts` para una prueba dirigida. `test.sh --all` corre la suite general.
- Los scripts usan Bubblewrap para builds y pruebas, y requieren Linux con pidfd y Python 3.9+ para gestionar servidores. La copia aislada toma los archivos versionados con sus cambios locales. Agregar los archivos fuente nuevos al índice para incluirlos.
- En la primera instalación, apuntar `HEXP_NPM_CACHE` a la caché npm verificada descrita en la [guía individual](docs/local-solo.md#preparar-y-arrancar). Se reutilizan las dependencias y los builds. Datos y logs quedan bajo `${XDG_STATE_HOME:-$HOME/.local/state}/hexplorers-local`, separados por checkout. `HEXP_STATE_HOME` permite usar otro directorio externo al checkout.
