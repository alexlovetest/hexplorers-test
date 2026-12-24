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
