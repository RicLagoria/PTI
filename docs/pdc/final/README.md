# Certificación de Entrega — Entrega Final: Integración, demo en vivo y defensa oral

*Integración de los Módulos*

> **Qué evalúa esta entrega:** el sistema completo funcionando de punta a punta, y que cada
> integrante pueda explicar cualquier parte del proyecto.

## Datos generales

| Campo | Valor |
|---|---|
| **Grupo N°** | 1 |
| **Integrantes** | Santiago Godoy · Jorge Iriarte · Ricardo Lagoria |
| **Temática y caso de uso** | Agricultura de precisión: detección de malezas en caña de azúcar a partir de ortomosaicos de drone |
| **Repositorio de GitHub** | https://github.com/RicLagoria/PTI (rama `pdc/final`) |
| **Tag / Release de esta entrega** | `v6-final` |
| **Fecha de entrega** | dd/mm/aaaa |

## Checklist de la entrega

| Requisito de la entrega | Cumple | Justificación breve / evidencia |
|---|---|---|
| Las seis capas (infraestructura, comunicación, middleware, seguridad, patrones/escalabilidad) funcionan integradas. | ☑&nbsp;Sí&nbsp;&nbsp;☐&nbsp;No | El sistema completo se levanta con un comando (`compose.dev.yml` + `compose.pdc.yml`) y se probó de punta a punta: ingreso por HTTPS, análisis en vivo, roles con `403`, failover con 3 réplicas y carga con k6. Detalle por capa en la tabla de abajo. |
| La demo en vivo fue ensayada de punta a punta antes de la presentación. | ☐&nbsp;Sí&nbsp;&nbsp;☐&nbsp;No | Guion con pasos, responsables y plan B: `docs/pdc/final/guion-demo.md`. |
| El repositorio de GitHub tiene el README, la carpeta /docs por módulo y un tag/release por entrega. | ☑&nbsp;Sí&nbsp;&nbsp;☐&nbsp;No | Índice en `docs/pdc/README.md`; una carpeta por módulo con certificado, informe y evidencias; tags `v0-plan` a `v5-seguridad` y `v6-final`. |
| Cada integrante puede explicar cualquier parte del proyecto, no solo la propia. | ☐&nbsp;Sí&nbsp;&nbsp;☐&nbsp;No | En la defensa cada uno expone módulos que no programó. Preparación: `docs/pdc/final/preguntas-defensa.md`. |
| Se repasaron las devoluciones de entregas anteriores y se resolvieron los pendientes señalados. | ☑&nbsp;Sí&nbsp;&nbsp;☐&nbsp;No | Lo que había quedado en "No" en la Entrega 5 está resuelto; ver la tabla de pendientes. |

## Cómo se integran las seis capas

| Capa | Qué aporta al sistema final |
|---|---|
| Arquitectura | Dos planos: Cliente (análisis) e IA (entrenamiento), con servicios de una responsabilidad cada uno |
| Infraestructura | Un contenedor Docker por servicio, un compose por plano y volúmenes para los datos |
| Comunicación | REST síncrono hacia la IA; SSE hacia el navegador; cola asíncrona para entrenar, con reclamo atómico entre workers |
| Middleware | Contratos OpenAPI verificados automáticamente y un registro de servicios con latido |
| Seguridad | Login con JWT, roles lector/colaborador/admin, HTTPS, límite de intentos de login, backup probado e informe STRIDE |
| Patrones y escalabilidad | API Gateway y mensaje-comando; `cliente-api` × 3 balanceado: con pool de conexiones atiende unas 3 veces más pedidos por segundo que con 1 réplica, sin errores, y resiste la caída de una réplica |

## Pendientes resueltos de entregas anteriores

| Entrega | Pendiente | Cómo se resolvió |
|---|---|---|
| 5 | No había autorización por rol | Tres roles, controlados en las dos APIs |
| 5 | Sin cifrado en tránsito | Gateway HTTPS (80 → 443); los puertos internos no se publican |
| 5 | Sin recuperación probada | Backup y restauración, con prueba que compara las filas de cada tabla |
| 5 | Sin informe de amenazas | Informe STRIDE en `docs/pdc/entrega-5-seguridad/` |

## Evidencia adicional

**Link al repositorio final con toda la info:**
https://github.com/RicLagoria/PTI/tree/v6-final/docs/pdc

---

### Espacio para el docente

| Nota | Corregido por | Fecha de corrección |
|---|---|---|
| ____ / 10 | | __ /__ / ____ |

**Observaciones:**
