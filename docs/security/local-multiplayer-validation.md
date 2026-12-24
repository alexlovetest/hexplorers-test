# Validación del multijugador local · 0.2

## Alcance y controles

La 0.2 se desarrolló en `feature/local-multiplayer` desde `5dab996` en `security/hardening`. La auditoría original se usó como referencia. El piloto optativo sirve el cliente y las salas en Node, con SQLite y sesiones de invitado. Comparte el motor, los mensajes de sala y el filtrado por asiento con el juego existente.

| Hallazgo | Implementación y alcance |
| --- | --- |
| H2 | Límite de 4 sockets sin autenticar por sala y 16 en el proceso, caducidad de 3 segundos y límites de upgrades y tramas. Hasta 16 identidades sin asiento por sala dejan capacidad para los jugadores. El piloto desactiva compresión WebSocket y limita la cola de salida. Se comprobó rechazo al agotar el cupo y reconexión al vencer el plazo. |
| M1 | La sala cierra espectadores activos al pasar a `none`. El cálculo de vistas y el manejo de mensajes comprueban la política, también si una conexión mantiene un adjunto anterior. Se comprobó la desconexión, el rechazo al volver a intentar y la ausencia de snapshot para el espectador revocado. |
| M2, M7 y B1 | El piloto emite sesiones de invitado de 12 horas, conserva el hash en SQLite, usa almacenamiento de pestaña y autentica el cierre de sesión antes de borrar la fila. Node cierra los sockets del invitado revocado y consulta el estado de sesión para procesar tramas o emitir vistas. Se comprobó un cierre legítimo, el rechazo de un token inválido, la expiración y el cierre de conexiones activas. |
| M3 | La API compartida cuenta bytes durante la lectura de JSON. Node limita el total a 128 KiB y acota el tiempo de cabeceras y solicitud. Se probaron el exceso de bytes multibyte y la cancelación de un flujo con longitud declarada menor. |
| B2 y B4 | El piloto exige el origen configurado para escrituras y upgrades. El listener solo acepta el Host público del piloto y permanece en loopback. Las cabeceras incorporan `nosniff`, bloqueo de enmarcado, política de referencia y restricciones de conexiones y formularios en CSP. |
| Privacidad, M4, M6 y M8 | Se mantiene el filtrado de snapshots, parches y eventos por asiento. El piloto excluye el reveal de las partidas cerradas o abandonadas, las repeticiones públicas, las cuentas, las amistades, las notificaciones externas y el chat libre. Las pruebas contrastan manos, hashes y permisos de jugadores y espectadores. |

## Entorno y comandos

Se reutilizó el wrapper de Bubblewrap con espacio de red propio y solo la interfaz de loopback, sin DNS, rutas externas, HOME real ni socket de Docker. La copia contiene los archivos del proyecto y las dependencias de Linux ya verificadas. Node efectivo 22.24.0, Vite 8.3.7 y ws 8.23.0. El manifiesto y el lockfile solo cambiaron el número de versión del proyecto. Los casos levantaron bases descartables y puertos efímeros.

```sh
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/tsc -p tsconfig.server.json --noEmit
./node_modules/.bin/tsc -p tsconfig.server.json --listFilesOnly
./node_modules/.bin/vitest run --maxWorkers=2 --no-color tests/server/private-files.test.ts tests/server/service-bootstrap.test.ts tests/server/listener.test.ts tests/server/node.test.ts tests/server/harbour.test.ts tests/server/local-multiplayer.test.ts tests/online/identity.test.ts tests/online/noninterference.test.ts tests/i18n.test.ts tests/redaction.test.ts
./node_modules/.bin/vitest run --maxWorkers=6 --no-color
HEXP_DEV_ONLINE=0 ./node_modules/.bin/vite build
HEXP_DEV_ONLINE=0 ./node_modules/.bin/vite build --ssr server/node/main.ts --outDir dist-server --emptyOutDir
node scripts/checks/multiplayer-local.mjs
```

## Resultados de la ejecución

- Ambos chequeos TypeScript pasaron. El listado del servidor confirmó la inclusión de `tests/server` y de las regresiones H1, H3 y M5.
- Regresiones dirigidas: **51 aprobadas en 10 archivos**. La integración probó asientos y colores distintos, inicio autorizado, un bot, sincronización de dos jugadores, rechazo de acciones fuera de turno, comercio, reconexión al mismo asiento, revocación de espectadores y privacidad al abandonar la partida.
- Suite general: **1.375 aprobadas, 10 omitidas por la configuración habitual**, en 129 archivos, de los cuales 122 se ejecutaron. Se conservó la selección original de pruebas.
- La compilación del cliente y del servidor pasó. El smoke del servidor compilado recibió dos invitados independientes en la misma sala y comprobó enlace de sala, loopback, cabeceras, rechazo de Host inesperado y rechazo de un enlace simbólico hacia un archivo privado.
- La primera prueba de integración usó `pending.player`, pero el contrato define `pending.players`. TypeScript lo detectó antes de ejecutar las pruebas. Se corrigió el acceso y se repitieron los chequeos. Node emitió el aviso habitual de que SQLite es experimental.
- El escaneo de `dist/` (226 archivos) y `dist-server/` (1 archivo) contrastó las entradas de `public/`, revisó rutas privadas, mapas fuente, enlaces simbólicos, patrones de credenciales y el antiguo identificador D1. No se detectaron coincidencias. El bundle del cliente conserva referencias públicas de metadatos, licencias y créditos. El bundle Node conserva literales de proveedores del modo general, cuyas rutas y servicios están deshabilitados en el piloto.
- Se inició el build verificado en el sandbox, con entorno limpio y datos sintéticos separados. `ss` confirmó escucha exclusiva en `127.0.0.1:8787`, el cliente devolvió HTTP 200 y `/api/config` confirmó que únicamente están activos el juego online y los invitados.

En este sandbox, la copia y los logs quedaron bajo `/tmp/hexplorers-v02.8dbqvgX1`. El escaneo se ejecutó con `python3 /tmp/hexplorers-v02.8dbqvgX1/inspect-build.py /tmp/hexplorers-v02.8dbqvgX1/validation-work`. El proceso del piloto y sus datos de arranque están referenciados en `pilot-run/pid` y `pilot-run/data`.

## Límites de la validación y aceptación pendiente

- Los invitados pueden leer su sesión desde JavaScript en la pestaña. Un compromiso del mismo origen podría exponer la credencial hasta que la sesión venza o se revoque. La política de sesiones persistentes, las cuentas existentes y Cloudflare necesitan una revisión propia.
- Los límites cubren el proceso Node y el origen de conexión. Una saturación sostenida o clientes detrás de un proxy compartido pueden causar rechazos temporales. Falta medir el comportamiento y validar TLS/WSS, certificados, firewall y reconexiones simultáneas en una LAN autorizada.
- Los datos privados de la partida se guardan en SQLite bajo el directorio privado del operador. La expiración de invitados no elimina los datos de salas. Los códigos de sala funcionan como invitaciones que se pueden compartir; un observador autorizado puede seguir viendo información pública u observar lo que ya recibió.
- Dos clientes WebSocket independientes verificaron el recorrido a nivel de protocolo. Quedan por aceptar la interacción gráfica en dos perfiles, el QR mediante cámara y la compatibilidad móvil física. La [guía del piloto](../online/local-multiplayer.md#acceso-y-aceptación-por-túnel-ssh) incluye el recorrido y el criterio para crear el tag anotado.
