# CRM Gimnasios Perú

CRM web **multinegocio** para gimnasios en Perú. Se vende a terceros (cada gimnasio es un cliente) con suscripción mensual.

## Estado del proyecto
Definición de producto **completa**. Arquitectura técnica **completa**.
- Documento de producto: `docs/definicion-producto.md` (versión unificada, plan único).
- Documento técnico: `docs/arquitectura-tecnica.md` (stack, arquitectura y decisiones técnicas).

## Objetivos del producto
1. Accesible para gimnasios pequeños.
2. Beneficios reales para el gimnasio (menos morosidad, más retención, menos trabajo manual).
3. Se cobra una mensualidad por el producto.
4. Los servicios externos los paga el proveedor del CRM, **sin riesgo de sobregiro** a su cargo.

## Reglas
- Responde siempre en español (Perú).
- Las tecnologías y la arquitectura están definidas en `docs/arquitectura-tecnica.md`. Cualquier cambio técnico debe ser coherente con ese documento.
- No asumas nada. Si falta información, detente y pregunta. Si el contexto es claro, continúa.
- No crees ni modifiques archivos fuera de `docs/` sin confirmación previa (incluye `CLAUDE.md` y `.claude/`).
- El producto debe ser escalable y multinegocio: un núcleo común y módulos que se activan o desactivan por negocio.
- Decisiones de producto se registran en `docs/definicion-producto.md`; decisiones técnicas en `docs/arquitectura-tecnica.md`.
- Una respuesta del usuario puede invalidar decisiones previas: avisa qué se ve afectado antes de modificar nada.

## Estructura
- `docs/definicion-producto.md`: documento unificado de producto.
- `docs/arquitectura-tecnica.md`: documento técnico (stack, arquitectura, decisiones).
- `.claude/rules/`: reglas por tipo de archivo.
- `.claude/settings.json`: permisos compartidos del proyecto.

## Archivos locales (no se versionan)
- `CLAUDE.local.md`: preferencias personales para este proyecto.
- `.claude/settings.local.json`: permisos personales.
