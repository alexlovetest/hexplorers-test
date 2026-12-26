# Hexplorers v0.4.0 · Modo compañero

**Objetivo.** Ofrecer una interfaz móvil opcional para partidas base multijugador. Completo sigue como modo predeterminado con sus tableros 2D y 3D. Compañero usa la misma sesión del jugador. [Plan aprobado](docs/companion-mode-v0.4.0.md)

**Estado.** `feature/mobile-companion` parte de `v0.3.0` (`af22a8b`). La etapa 1 terminó en `b603fff`. El usuario confirmó visualmente Completo 2D, Completo 3D y proyector tras la refactorización de la etapa 1. Queda pendiente la aceptación del recorrido de espectador. [Sesión online](src/online/session.ts)

**Etapa 2.** Los ajustes del menú principal (Juego) y la sala guardan la interfaz en el navegador. Con Compañero seleccionado, el enlace de jugador abre la sala y el panel base sin iniciar los gráficos. El panel presenta la mano privada, el turno, la fase, los costes y el comercio en español e inglés. Completo abre las partidas con expansiones. La vista previa indica cuándo una acción requiere tablero y permite reabrir la sala en Completo, que pasa a ser la preferencia local. [Panel](src/ui/Companion.tsx) · [Preferencia](src/app/playerInterface.ts)

**Pruebas.** Pasaron 63 pruebas dirigidas en 13 archivos, incluidas las cuatro del piloto Node en loopback. El build multijugador pasó los dos chequeos TypeScript y las compilaciones de producción. Se comprobó que los módulos estáticos del recorrido directo de Compañero excluyen el motor gráfico y las solicitudes de contexto WebGPU o WebGL. Las pruebas dirigidas cubren ruta de entrada, sesión, privacidad, comercio, decisiones y proyector. [Pruebas de sesión](tests/online/session.test.ts)

**Aceptación visual.** Servidor multijugador en [127.0.0.1:8788](http://127.0.0.1:8788/) porque el puerto habitual está ocupado. Para probar el arranque directo, elegí Compañero en Juego o en la sala y volvé a abrir el enlace de jugador en ese navegador.

**Pendientes.** Aceptación visual de Compañero y conteo automatizado de solicitudes WebGPU/WebGL en un navegador real. El sandbox no tenía un navegador instalado y la descarga quedó sujeta a aprobación de red. También siguen pendientes las pruebas de espectador, móviles físicos, QR con cámara y LAN. La continuidad de pantalla completa y Screen Wake Lock depende del navegador y el sistema. [Riesgos del piloto](docs/releases/v0.2.0.md#riesgos-residuales) · [Validación del proyector](docs/releases/v0.3.0.md#cierre-de-la-030)

**Próxima tarea.** Tras la aceptación y autorización, integrar el mapa 2D bajo demanda y las selecciones espaciales en la etapa 3. [Plan incremental](docs/companion-mode-v0.4.0.md#5-plan-incremental)

**Versiones cerradas.** [0.1.0](docs/releases/v0.1.0.md) · [0.2.0](docs/releases/v0.2.0.md) · [0.3.0](docs/releases/v0.3.0.md)
