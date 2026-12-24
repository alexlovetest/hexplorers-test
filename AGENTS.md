# Desarrollo de Hexplorers

- Mantener `security/hardening` como referencia de la 0.1 y trabajar la 0.2 en `feature/local-multiplayer`. Registrar hitos en commits pequeños. Crear tags anotados de versión tras las pruebas y la aceptación funcional. El trabajo de esta entrega es local.
- Conservar los identificadores del motor, las vistas separadas por asiento y los contratos existentes. Traducir la interfaz mediante los catálogos de `src/i18n/`.
- Instalar con `npm ci --ignore-scripts --no-audit --no-fund`. Ejecutar pruebas y builds en la copia aislada descrita en `docs/security/validation-report.md`, con entorno limpio, sin salida de red, bases sintéticas y puertos efímeros en loopback.
- Usar el servidor Node en loopback para el piloto. La exposición en LAN requiere autorización explícita, HTTPS/WSS, orígenes exactos y firewall.
- Actualizar PROGRESS.md al completar cada hito. Registrar cambios de versión en CHANGELOG.md.
- Leer solo las secciones y archivos necesarios para la tarea. Acotar las búsquedas y sus resultados, y evitar lecturas repetidas.
- Ejecutar primero las pruebas dirigidas. Reservar la suite completa para los hitos de validación que la requieran.
- Responder de forma concisa, con resultados, verificaciones pendientes y el próximo paso.
