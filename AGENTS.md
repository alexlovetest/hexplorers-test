# Desarrollo de Hexplorers

- Mantener `security/hardening` como referencia de la 0.1 y `feature/local-multiplayer` como base de la 0.2. Registrar hitos en commits pequeños. Crear tags anotados de versión tras las pruebas y la aceptación funcional. El trabajo de esta entrega es local.
- Conservar los identificadores del motor, las vistas separadas por asiento y los contratos existentes. Traducir la interfaz mediante los catálogos de `src/i18n/`.
- Para el desarrollo en Docker Sandbox, usar el [ciclo local](#ciclo-local). Para auditorías, usar la [copia aislada sin red y con datos sintéticos](docs/security/local-workflow.md#auditorías-con-bubblewrap).
- Usar el servidor Node en loopback para el piloto. La exposición en LAN requiere autorización explícita, HTTPS/WSS, orígenes exactos y firewall.
- Leer solo las secciones y archivos necesarios para la tarea. Acotar las búsquedas y sus resultados, y evitar lecturas repetidas.
- Ejecutar primero las pruebas dirigidas. Reservar la suite completa para los hitos de validación que la requieran.
- Responder de forma concisa, con resultados, verificaciones pendientes y el próximo paso.

## Traspaso entre sesiones y cierre de versiones

- Actualizar [PROGRESS.md](PROGRESS.md) al completar cada hito. Mantener un traspaso breve de la versión activa con rama o referencia, objetivo, estado, decisiones que condicionan el trabajo, pruebas, verificaciones pendientes y próxima tarea.
- Al cerrar una versión, mover sus avances detallados a `docs/releases/vX.Y.Z.md`. Conservar hitos, decisiones arquitectónicas, resultados, aceptación manual, riesgos y verificaciones pendientes. Resumir el resultado de las verificaciones y enlazar los informes existentes para consultar el detalle. Mantener visibles en el traspaso los pendientes que afecten a la versión activa, con enlaces a sus cierres.
- Registrar los cambios de cada versión en [CHANGELOG.md](CHANGELOG.md) con un resumen y un enlace a su cierre. Mantener [docs/roadmap.md](docs/roadmap.md) para la planificación futura, sus dependencias y los criterios de aceptación.

## Ciclo local

- Instalar con `scripts/local/install.sh`, compilar con `scripts/local/build.sh solo` o `scripts/local/build.sh multiplayer` y arrancar con `scripts/local/start.sh` en el mismo modo.
- Ejecutar pruebas dirigidas con `scripts/local/test.sh <filtro>`. Consultar la [guía local](docs/local-solo.md#preparar-y-arrancar) para puertos, logs, estado y detención.
