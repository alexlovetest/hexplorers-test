# Progreso de la 0.2

## Base y alcance

- Objetivo: partida multijugador local con invitados, privacidad por asiento y controles de abuso.
- Base recuperable: rama `security/hardening`, commit `5dab996`, incluye la remediación y la 0.1. Rama de trabajo: `feature/local-multiplayer`. El árbol estaba limpio y no había tags.
- Validación previa de la 0.1: dos chequeos TypeScript, 183 pruebas dirigidas y build aislado. El recorrido visual bilingüe quedó pendiente.
- Decisión: piloto Node con sala y protocolo existentes. Cuentas y servicios externos quedan fuera. Documentación inicial en AGENTS.md y CHANGELOG.md.
- Próximo paso: cerrar los bloqueantes de admisión, revocación, tamaño de solicitudes y origen.
