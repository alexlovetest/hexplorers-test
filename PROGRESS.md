# Traspaso de desarrollo · Hexplorers 0.2

## Estado actual

- Rama de trabajo `feature/local-multiplayer`. La referencia estable de la 0.1 y su remediación es `security/hardening` en `5dab996`.
- Hitos de la 0.2: `be1ff7f` (base y convenciones), `e46c67f` (seguridad e integración del piloto), `805bc06` (interfaz bilingüe y versión), `740b032` (validación y arranque).
- Validación existente: pasaron ambos chequeos TypeScript, 51 pruebas dirigidas, 1.375 pruebas de la suite general (10 omitidas por sus condiciones originales), builds de cliente y servidor, el smoke y la inspección de artefactos. Dos clientes WebSocket independientes verificaron los flujos de juego. [Informe de validación 0.2](docs/security/local-multiplayer-validation.md)
- El backend fue validado en `http://127.0.0.1:8787`. Usar la IP numérica exacta con el túnel privado de VS Code Remote SSH. [Guía de acceso](docs/online/local-multiplayer.md#acceso-y-aceptación-por-túnel-ssh)
- El piloto sigue limitado a loopback. La LAN requiere autorización explícita, validación de TLS/WSS, firewall y cuotas del proxy. El bearer de invitado es legible desde JavaScript en su pestaña durante su vigencia de hasta 12 horas. [Riesgos residuales](docs/security/local-multiplayer-validation.md#límites-de-la-validación-y-aceptación-pendiente)

## Ciclo local

- Desde el checkout, ejecutar `scripts/local/start.sh solo` o `scripts/local/start.sh multiplayer`. Usar el mismo modo con `scripts/local/status.sh` y `scripts/local/stop.sh`. Para servir un build nuevo, detener y arrancar el modo correspondiente.
- Para compilar sin arrancar, usar `scripts/local/build.sh multiplayer` o `scripts/local/build.sh solo`. Para validar, ejecutar `scripts/local/test.sh tests/server/listener.test.ts` o `scripts/local/test.sh --all`. Cada ejecución de pruebas imprime el resumen y la ruta al log completo. [Preparación y almacenamiento](AGENTS.md#ciclo-local)
- Se comprobó la instalación sin red y, con procesos y comandos de prueba, la protección entre modos, la reutilización de builds, los filtros y los logs. Queda por ejecutar el ciclo con builds reales en un entorno que permita Bubblewrap y sockets en loopback.

## Próxima tarea

1. Investigar la **posible regresión visual del menú principal**. Su ancho observado pasó de aproximadamente 400 a 537 px y la causa sigue pendiente. Comparar la 0.1 (`5dab996`) con la 0.2 (`740b032`) en el mismo viewport, idioma y tema. Empezar por el menú en [App.tsx](src/ui/App.tsx) y los estilos de `.title-screen` y `.menu-plaque` en [ui.css](src/styles/ui.css).
2. Completar la **aceptación gráfica multijugador en dos perfiles independientes**. Seguir el [recorrido por túnel SSH](docs/online/local-multiplayer.md#acceso-y-aceptación-por-túnel-ssh). Para diagnosticar el lobby, consultar [Harbour.tsx](src/ui/online/Harbour.tsx) y la [regresión de protocolo](tests/server/local-multiplayer.test.ts).
3. Tras la aceptación, crear el tag anotado `v0.2.0` sobre el commit validado. La 0.3 sigue como etapa futura en el [roadmap](docs/roadmap.md).
