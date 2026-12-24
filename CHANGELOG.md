# Historial de cambios

## 0.3.0 · Modo proyector

Entrega local en `feature/projector-mode`. El usuario confirmó el acceso directo, la sala de espera, el tablero público y los controles de presentación en escritorio. Quedan pendientes el acceso LAN, las pruebas con celulares físicos y el escaneo del QR con cámara. [Validación y traspaso](PROGRESS.md#cierre-de-la-030)

- Primera etapa del modo proyector. El anfitrión puede copiar un enlace público de solo lectura desde la sala. La pantalla usa una sesión invitada independiente y recibe el tablero, los eventos y los resultados públicos mediante la conexión WebSocket existente. [Alcance y decisiones](docs/roadmap.md#4-pantalla-compartida-para-proyector--03)
- Corregida la apertura directa de `/p/CODE` al cargar la aplicación.
- Vista de escritorio para el proyector, en español e inglés, con jugador activo, turno, fase, distinciones, reserva, tirada y acontecimientos públicos. Reutiliza el tablero y sus animaciones.
- Sala de espera de solo lectura para el proyector con código ampliado, QR de jugador, asientos y reglas en vivo. Las invitaciones usan el origen público configurado y la pantalla abre el tablero al iniciar la partida.
- Controles de presentación para el proyector con pantalla completa, barra que se oculta por inactividad, escala de 100 %, 125 % o 150 % y preferencias locales separadas. La pantalla se mantiene activa en navegadores compatibles.

## 0.2.0 · Piloto local

Entrega local identificada por el tag anotado `v0.2.0`. El usuario confirmó la instalación, compilación y ejecución locales, Codex en «Ask for approval» y el multijugador en dos perfiles independientes. [Estado y traspaso](PROGRESS.md)

- Piloto Node para salas invitadas con código, enlace y QR, asientos, bots, comercio, reconexión y espectadores revocables.
- Admisión WebSocket acotada, validación estricta de origen, límites HTTP por bytes y sesiones invitadas con expiración y revocación.
- Separación de vistas por asiento y sin publicación de la repetición íntegra en el piloto.
- Inglés y español en el menú multijugador, la sala, las invitaciones y los estados principales de conexión.
- Scripts Bash para instalar, compilar, probar, arrancar, consultar y detener el piloto en loopback. Reutilizan dependencias y builds vigentes y guardan logs y datos fuera del checkout. Bubblewrap queda disponible para auditorías.
- Arranque en loopback y diseño para un proxy HTTPS/WSS en LAN sujeto a validación y autorización.
- Siguen pendientes el QR con cámara, la compatibilidad en móviles físicos y la reproducción de la diferencia de ancho observada en el menú. El bearer de invitado sigue accesible desde JavaScript en su pestaña hasta que caduque o se revoque. [Riesgos residuales](PROGRESS.md#riesgos-residuales)

## 0.1.0

- Inglés y español con detección inicial, selector dinámico y preferencia persistente.
- Traducción del flujo individual y la partida base.
- Remediación de seguridad inicial y actualización de Vite y ws. Detalles en `docs/security/`.
