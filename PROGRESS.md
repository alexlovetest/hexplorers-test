# Hexplorers 0.3 · Primera etapa del modo proyector

## Cierre de la 0.2

- Versión local `v0.2.0` en `feature/local-multiplayer`, con el flujo de `chore/simplify-local-workflow` integrado por fast-forward. La referencia de la 0.1 sigue en `security/hardening` (`5dab996`).
- El usuario confirmó que funcionan los scripts de instalación, compilación y arranque, que Codex está en «Ask for approval» y que el multijugador funciona en dos perfiles independientes del navegador.
- En los hitos `740b032`, `2fc9219` y `8a6d890` se registraron la validación del piloto y del flujo local. La validación previa del piloto incluye ambos chequeos de TypeScript, 51 pruebas dirigidas, 1.375 pruebas de la suite general (10 omitidas por sus condiciones originales), builds de cliente y servidor y un smoke con dos clientes WebSocket independientes. El cierre solo incorpora documentación y reutiliza esas verificaciones. [Informe de validación 0.2](docs/security/local-multiplayer-validation.md)
- El backend se validó en `http://127.0.0.1:8787`. El flujo diario reutiliza `node_modules` y los builds vigentes. Bubblewrap queda disponible para auditorías. [Ciclo local](docs/local-solo.md#preparar-y-arrancar) · [Acceso por túnel](docs/online/local-multiplayer.md#acceso-y-aceptación-por-túnel-ssh)

## Riesgos residuales

- El piloto usa loopback. Una prueba en LAN requiere autorización explícita, orígenes exactos, TLS/WSS, firewall y validación de los límites de admisión detrás del proxy. Quedan por verificar el QR con cámara y los dispositivos móviles físicos.
- El bearer de invitado es accesible desde JavaScript en su pestaña durante un máximo de 12 horas. La expiración de invitados conserva los datos privados de las salas en el SQLite local. [Límites de la validación](docs/security/local-multiplayer-validation.md#límites-de-la-validación-y-aceptación-pendiente)
- El ancho observado del menú principal pasó de unos 400 a 537 px. Entre `5dab996` y la 0.2, `.title-screen`, `.menu` y `.menu-plaque` conservan sus reglas, incluido el ancho base de 400 px y sus variantes adaptativas. El único cambio en `App.tsx` traduce los títulos de crear y unirse a una sala. La comparación de código queda cerrada sin ajuste visual. Para confirmar el origen de la medición, queda pendiente comparar ambas versiones con el mismo viewport, zoom, idioma, tema y elemento medido. [Menú](src/ui/App.tsx#L497) · [Estilos](src/styles/ui.css#L3495)

## Primera etapa de la 0.3

- `feature/projector-mode` parte de `v0.2.0`. El anfitrión copia `/p/CODE` desde la sala cuando se permiten espectadores. La pantalla abre una sesión invitada propia, espera el comienzo y usa el tablero y las animaciones existentes.
- El saludo fija el acceso de solo lectura. La sala aplica el permiso de espectadores y las revocaciones vigentes. El proyector usa la visibilidad del espectador y excluye chat, datos de cuenta, decisiones privadas y la repetición íntegra. [Decisiones de arquitectura](docs/roadmap.md#4-pantalla-compartida-para-proyector--03)
- Las pruebas dirigidas cubren admisión, mensajes rechazados, revocación, privacidad con niebla y cartas ocultas, reconexión, recuperación de la sala y resultados. Queda pendiente la aceptación visual en dos pantallas y el trabajo cinematográfico. [Pruebas de sala](tests/server/projector.test.ts) · [Piloto Node](tests/server/local-multiplayer.test.ts)
- El arranque del navegador ahora reconoce la ruta directa `/p/CODE` y utiliza el mismo patrón que el lector de enlaces. [Regresión de navegación](tests/online/identity.test.ts)
