# Progreso de la 0.2

## Base y alcance

- Objetivo: partida multijugador local con invitados, privacidad por asiento y controles de abuso.
- Base recuperable: rama `security/hardening`, commit `5dab996`, incluye la remediación y la 0.1. Rama de trabajo: `feature/local-multiplayer`. El árbol estaba limpio y no había tags.
- Validación previa de la 0.1: dos chequeos TypeScript, 183 pruebas dirigidas y build aislado. El recorrido visual bilingüe quedó pendiente.
- Decisión: piloto Node con sala y protocolo existentes. Cuentas y servicios externos quedan fuera. Documentación inicial en AGENTS.md y CHANGELOG.md.
- Próximo paso: cerrar los bloqueantes de admisión, revocación, tamaño de solicitudes y origen.

## Controles del piloto Node e integración de protocolo

- Objetivo: limitar la superficie invitada y mantener el aislamiento por asiento durante una partida y su reconexión.
- Archivos: `server/node/`, `server/http/`, `server/room/room.ts`, `server/services/index.ts`, `server/core/ports.ts`, `src/net/protocol.ts`, `src/online/identity.ts` y `tests/server/local-multiplayer.test.ts`.
- Decisiones: piloto optativo `HEXP_LOCAL_MULTIPLAYER=1`, origen único, cupos y plazo previo a hello, sesiones de invitado con 12 horas de vigencia absoluta y cierre activo, espectador revocable, sin chat libre ni repeticiones públicas. Las rutas de cuentas y servicios externos quedan fuera del piloto.
- Pruebas: los dos chequeos de tipos y 17 pruebas dirigidas pasaron antes del ajuste final de límites. La integración usa dos invitados, un espectador, SQLite descartable y conexiones WebSocket independientes en loopback. Pasos cubiertos: asientos, bot, inicio, comercio, vistas privadas, reconexión, revocación, expiración y orígenes.
- Commit: `Secure the Node guest-only multiplayer pilot`.
- Próximo paso: cerrar la traducción principal de la sala, ejecutar la suite completa y validar los builds.

## Interfaz bilingüe del piloto

- Objetivo: completar el flujo principal de creación, unión, lobby, invitaciones y reconexión en inglés y español.
- Archivos: `src/ui/online/`, `src/ui/App.tsx`, `src/i18n/`, `src/online/api.ts`, `tests/i18n.test.ts`, `tests/online/identity.test.ts`, `docs/i18n.md`, `docs/roadmap.md`, `CHANGELOG.md`, `package.json` y `package-lock.json`.
- Decisiones: usar catálogos reactivos, dejar nombres y códigos como datos, ofrecer cierre de sesión invitada en Perfil y ocultar controles de servicios excluidos. El manifiesto tiene versión 0.2.0. El tag sigue condicionado a la aceptación.
- Pruebas: se prepararon casos de interpolación de códigos y persistencia exclusiva de pestaña para invitados locales. Los dos chequeos TypeScript pasaron para la interfaz antes de incluir esas aserciones adicionales.
- Commit: `Localize the multiplayer lobby and guest flow`.
- Próximo paso: registrar la validación final, el recorrido de aceptación y el procedimiento de lanzamiento en loopback.

## Validación y arranque local

- Objetivo: verificar ambas capas del sistema y dejar el piloto accesible por loopback.
- Archivos: `tests/server/local-multiplayer.test.ts`, `scripts/checks/multiplayer-local.mjs`, `docs/online/local-multiplayer.md`, `docs/security/local-multiplayer-validation.md`, `docs/security/remediation-log.md` y `docs/roadmap.md`.
- Resultados: dos chequeos TypeScript, 51 pruebas dirigidas, 1.375 pruebas aprobadas en la suite general, 10 omitidas por sus condiciones originales, dos builds y smoke satisfactorios. Se inspeccionaron los artefactos y no aparecieron indicadores de archivos privados o secretos.
- Punto recuperable: `5dab996` conserva la 0.1 y su remediación. Hitos posteriores `be1ff7f` (convenciones), `e46c67f` (controles y protocolo), `805bc06` (interfaz y versión) y el commit `Validate and document the local multiplayer pilot`.
- Operación: la copia aislada y los logs están en `/tmp/hexplorers-v02.8dbqvgX1`. El build responde por HTTP en `127.0.0.1:8787`; el PID y logs están en `pilot-run/`. Los comandos para repetirlo y el procedimiento de aceptación están en `docs/online/local-multiplayer.md`.
- Bloqueantes para release y próximo paso: completar el recorrido gráfico de dos perfiles mediante el túnel privado de VS Code. Si se acepta, crear el tag anotado `v0.2.0` sobre el commit validado. Para LAN se requiere autorización y verificación adicional de TLS/WSS, firewall, certificados, reconexión y cuotas compartidas. Las versiones 0.3 y 0.4 siguen en el roadmap.
