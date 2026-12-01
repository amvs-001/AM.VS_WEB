# Guía de primeras pruebas

Esta guía antigua describía la web antes de conectar la autenticación, el panel y la gestión musical. No ejecutes sus instrucciones históricas de configuración sobre el proyecto activo.

La documentación vigente del panel y las migraciones está en [GUIA-PANEL-ADMIN.md](./GUIA-PANEL-ADMIN.md). La lista de comprobaciones manuales está en [CHECKLIST-PRUEBAS.md](./CHECKLIST-PRUEBAS.md).

## Continuar con la fase 3

1. Revisa primero que `git status --short --branch` no muestre cambios ajenos.
2. Ejecuta `npm run build`.
3. En el proyecto Supabase usado por la web, ejecuta `supabase/phase3_events_public_content.sql` después de las migraciones de administración, roles y gestión musical.
4. Comprueba el editor de actuaciones, la agenda y las páginas de noticias usando sólo registros temporales. Sigue la sección 9 de `CHECKLIST-PRUEBAS.md`.
5. No repitas `schema.sql` o `seed.sql` en producción ni modifiques actuaciones o noticias reales para probar.

La migración de Fase 3 no borra filas: añade columnas y crea la tabla de referencias entre actuaciones y marchas.
