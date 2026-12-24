# Historial de cambios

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
