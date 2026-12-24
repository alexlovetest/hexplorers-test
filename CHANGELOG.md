# Historial de cambios

## Sin publicar

- Scripts Bash para compilar, probar, arrancar, consultar y detener Hexplorers en loopback. Reutilizan builds y dependencias, conservan logs completos y mantienen los datos del piloto fuera del checkout.

- Flujo diario de Docker Sandbox con instalación explícita, caché habitual de npm y Bubblewrap reservado como opción de auditoría.

## 0.2.0 · Piloto local

La aceptación gráfica y el tag estable siguen pendientes. [Estado y traspaso](PROGRESS.md)

- Piloto Node para salas invitadas con código, enlace y QR, asientos, bots, comercio, reconexión y espectadores revocables.
- Admisión WebSocket acotada, validación estricta de origen, límites HTTP por bytes y sesiones invitadas con expiración y revocación.
- Separación de vistas por asiento y sin publicación de la repetición íntegra en el piloto.
- Inglés y español en el menú multijugador, la sala, las invitaciones y los estados principales de conexión.
- Arranque en loopback y diseño para un proxy HTTPS/WSS en LAN sujeto a validación y autorización.

## 0.1.0

- Inglés y español con detección inicial, selector dinámico y preferencia persistente.
- Traducción del flujo individual y la partida base.
- Remediación de seguridad inicial y actualización de Vite y ws. Detalles en `docs/security/`.
