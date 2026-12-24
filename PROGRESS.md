# Hexplorers 0.3 · Modo proyector

## Preparación del remoto en GitHub

- Se configuró `origin` con el destino del enlace, `https://github.com/alexlovetest/hexplorers-test`. La comprobación inicial con `git ls-remote origin` terminó con código 0 y devolvió cero referencias. El usuario autorizó el primer push de las cinco ramas y los dos tags revisados.
- Se revisaron 17 commits, dos tags anotados y 1.047 blobs locales. La búsqueda heurística incluyó versiones históricas de archivos, mensajes y metadatos de Git. Las coincidencias de claves y tokens correspondieron a formatos declarados en el código y a datos de prueba. No se identificaron credenciales operativas.
- La publicación incluiría dos direcciones de correo en los metadatos de Git, una local y una de ejemplo, y rutas de un directorio personal en [la auditoría inicial](docs/security/initial-security-audit.md). Se omitieron esos valores de este registro.
- `LICENSE` (Apache 2.0), `NOTICE` y `THIRD_PARTY_NOTICES.md` coinciden con el archivo fuente y con el commit inicial. La atribución del README se conserva. La sección 4(b) exige avisos visibles en archivos modificados al redistribuir. La revisión encontró archivos modificados respecto del original sin ese aviso, entre ellos [el cliente en línea](src/online/client.ts).
- No se encontraron workflows de GitHub Actions en el árbol actual, en el historial local ni en el archivo fuente.

| Rama autorizada | Commit revisado antes de registrar la preparación |
| --- | --- |
| `master` | `9700f7b` |
| `security/hardening` | `5dab996` |
| `feature/local-multiplayer` | `063c8d4` |
| `chore/simplify-local-workflow` | `063c8d4` |
| `feature/projector-mode` (actual) | `af22a8b` |

| Tag anotado autorizado | Commit apuntado |
| --- | --- |
| `v0.2.0` | `063c8d4` |
| `v0.3.0` | `af22a8b` |

Este registro se incorpora en un commit de `feature/projector-mode` posterior al tag `v0.3.0`. `docs/companion-mode-v0.4.0.md` sigue sin seguimiento y queda fuera del envío.

## Cierre de la 0.3.0

- Se actualizó la versión a `0.3.0` en el manifiesto y el lockfile, con las mismas dependencias.
- Pasaron ambos chequeos de TypeScript y las compilaciones del cliente y del servidor. La inspección de `dist/` (227 archivos) y `dist-server/` (1 archivo) cotejó los 136 archivos de `public/` y no encontró rutas privadas, mapas fuente, enlaces simbólicos ni coincidencias con los patrones de credenciales revisados. El smoke del servidor compilado comprobó dos invitados independientes en la misma sala, validación de `Host` y `Origin` y rechazo de un enlace simbólico a un archivo privado. [Smoke del piloto](scripts/checks/multiplayer-local.mjs)
- Pasaron 44 pruebas dirigidas en 10 archivos. Cubrieron el acceso directo y reenviado de `/p/CODE`, la transición al tablero, el rechazo de acciones y de traspasos de asiento, y la revocación por permiso de sala o cierre de sesión del invitado. También comprobaron la reconexión con parches y snapshots, la sincronización de asientos y partida, y la privacidad de cartas, niebla, decisiones, credenciales, chat y repetición. El HUD y la sala se probaron en español e inglés. [Navegación](tests/online/identity.test.ts) · [Proyector](tests/server/projector.test.ts) · [Piloto Node](tests/server/local-multiplayer.test.ts) · [HUD](tests/projectorHud.test.ts) · [Sala de espera](tests/projectorHarbour.test.ts)
- La suite general (`scripts/local/test.sh --all`) pasó con 1.393 pruebas aprobadas y 10 omitidas por las condiciones del nivel normal. Las simulaciones, las decisiones de interfaz y la presentación de tiradas cubrieron el modo individual. Las partidas completas con clientes independientes y el piloto con WebSocket real comprobaron asientos, comercio, recuperación de la vista privada y revocación del espectador convencional. [Simulación](tests/simulation.test.ts) · [Decisiones](tests/decisionFlows.test.ts) · [Tiradas](tests/dicePresentation.test.ts) · [Partidas online](tests/e2e/online.test.ts) · [Piloto Node](tests/server/local-multiplayer.test.ts)
- El usuario confirmó la apertura directa de `/p/CODE`, la presentación de la sala de espera, el tablero público y los controles de presentación en escritorio. Las pruebas automatizadas cubren la pantalla completa en el documento, el ajuste de escala, la recuperación de la barra oculta y la degradación segura cuando Screen Wake Lock falla. [Pruebas de presentación](tests/projectorPresentation.test.ts)
- La validación se limita al piloto local en loopback. Quedan pendientes el acceso LAN, las pruebas con celulares físicos y el escaneo del QR desde un dispositivo que pueda alcanzar el origen configurado. La continuidad de la pantalla completa y de Screen Wake Lock depende del navegador y del sistema. [Riesgos del piloto](#riesgos-residuales)
- La 0.4 retomará la interfaz complementaria elegida por cada jugador, conservando su identidad, asiento, permisos y vista privada. La evolución audiovisual del proyector queda registrada para trabajo futuro. [Roadmap](docs/roadmap.md#5-interfaz-móvil-de-jugador-sin-3d--04)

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
- Las pruebas dirigidas cubren admisión, mensajes rechazados, revocación, privacidad con niebla y cartas ocultas, reconexión, recuperación de la sala y resultados. El usuario validó manualmente el acceso por `/p/CODE`. [Pruebas de sala](tests/server/projector.test.ts) · [Piloto Node](tests/server/local-multiplayer.test.ts)
- El arranque del navegador ahora reconoce la ruta directa `/p/CODE` y utiliza el mismo patrón que el lector de enlaces. [Regresión de navegación](tests/online/identity.test.ts)

## Segunda etapa de la 0.3

- Vista pública de escritorio con jugador activo, turno y fase. Los paneles muestran nombres, avatares, colores, puntos públicos, cantidades de cartas y titulares de la Ruta más larga y el Ejército más grande. La reserva y el registro breve de acontecimientos públicos usan los componentes existentes y dejan libre el espacio del tablero.
- El tablero mantiene sus animaciones. La tirada se muestra desde los eventos recibidos o desde la vista pública al entrar, cuando la sala aún conserva los dados de ese turno. Si el navegador entra entre tiradas y la vista ya no contiene los dados anteriores, el indicador aparece con la siguiente tirada.
- Pasaron 58 pruebas dirigidas, ambos chequeos de tipos y la compilación del cliente y del servidor. Las pruebas de renderizado cubren el estado de partida en español e inglés, los paneles, la reserva, la tirada y el registro neutral. El piloto sirve la compilación en `127.0.0.1:8787` para la aceptación visual en pantalla grande. [Pruebas del HUD](tests/projectorHud.test.ts)

## Tercera etapa de la 0.3

- `/p/CODE` muestra una sala de espera bilingüe con código ampliado, QR de jugador, asientos y reglas. El enlace `/r/CODE` del QR y el enlace `/p/CODE` que copia el anfitrión usan el origen público configurado por el servidor.
- La bienvenida y las actualizaciones WebSocket entregan el asiento del anfitrión, la preparación y la dificultad de los bots como datos públicos de la sala de espera. Los asientos se actualizan con la conexión de cada persona y el inicio de la partida abre el tablero automáticamente. [Pruebas de sala](tests/server/projector.test.ts) · [Pruebas de interfaz](tests/projectorHarbour.test.ts)
- Pasaron 48 pruebas dirigidas, incluidos los WebSocket reales del piloto, ambos chequeos de tipos y la compilación. El usuario validó la presentación visual de la sala de espera. Queda pendiente escanear el QR desde un dispositivo con acceso al origen configurado. [Ciclo local](docs/local-solo.md#preparar-y-arrancar)

## Cuarta etapa de la 0.3

- La sala de espera y el tablero tienen controles de presentación con pantalla completa. La pantalla completa se aplica al documento para conservarla al pasar al tablero. La barra reserva su espacio y se oculta tras cuatro segundos de inactividad. Vuelve con el puntero, el tacto o el teclado.
- El perfil local del proyector conserva la vista 2D/3D, el idioma, la calidad, el sonido y la escala de 100 %, 125 % o 150 %. En ventanas pequeñas se limita la escala efectiva al espacio disponible. Se reutilizan los gestos y los controles de centrado, zoom y giro de la cámara.
- El proyector solicita Screen Wake Lock mientras su pantalla está visible y vuelve a solicitarlo al regresar a la pestaña. Cuando el navegador lo rechaza o carece de la API, la proyección sigue disponible y el sistema conserva su política de suspensión.
- Pasaron 50 pruebas dirigidas, ambos chequeos de tipos y la compilación. [Pruebas de presentación](tests/projectorPresentation.test.ts)
