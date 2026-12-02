# Checklist de pruebas

No se marca ninguna prueba como completada sin ejecutarla realmente.

## 1. Arranque local

- [ ] Ejecutar `npm install`
- [ ] Ejecutar `npm run dev`
- [ ] Comprobar que el sitio abre en `http://localhost:5173`
- [ ] Verificar que el menú funciona en móvil y escritorio

## 2. Verificación de TypeScript y compilación

- [ ] Ejecutar `npm run build`
- [ ] Comprobar que no hay errores de TypeScript
- [ ] Confirmar que la carpeta `dist` se genera correctamente

## 3. Verificación de rutas

- [ ] Comprobar `/`
- [ ] Comprobar `/historia`
- [ ] Comprobar `/repertorio`
- [ ] Comprobar `/actuaciones`
- [ ] Comprobar `/galeria`
- [ ] Comprobar `/componentes`
- [ ] Comprobar `/patrocinadores`
- [ ] Comprobar `/contacto`
- [ ] Comprobar `/admin`
- [ ] Iniciar sesión con roles Administrador y Superadministrador; comprobar que el menú cambia a su panel y que cada editor abre su propia página
- [ ] Confirmar que las páginas de estado, estadísticas, mantenimiento y textos generales solo aparecen para Superadministrador
- [ ] Comprobar una ruta 404

## 4. Validación de formularios

- [ ] Validar que falta el nombre
- [ ] Validar mail incorrecto
- [ ] Validar teléfono vacío
- [ ] Validar mensaje breve
- [ ] Confirmar que se muestra mensaje de éxito cuando el formulario es correcto

## 5. Seguridad y permisos

- [ ] Comprobar que el panel no se abre sin autenticación
- [ ] Revisar que las políticas RLS están preparadas en `supabase/policies.sql`
- [ ] Confirmar que no hay `service_role` en el frontend
- [ ] Confirmar que no se usan contraseñas en tablas propias

## 6. Supabase

- [ ] Crear proyecto Supabase
- [ ] Ejecutar `supabase/schema.sql`
- [ ] Ejecutar `supabase/seed.sql`
- [ ] Después de configurar los roles, ejecutar `supabase/phase2_musical_management.sql`
- [ ] Comprobar que las tablas existen
- [ ] Comprobar que existen `music_voices`, `music_assignments`, `music_resources` y el bucket privado `music-library`
- [ ] Configurar variables de entorno
- [ ] Probar lectura de datos públicos con un proyecto real

## 7. Storage

- [ ] Crear buckets de gallery, news, repertoire, sponsors, members, assets
- [ ] Subir un archivo de prueba
- [ ] Confirmar que la ruta se almacena en la base de datos
- [ ] Comprobar y documentar permisos según corresponda

## 8. Fase 2: gestión musical

- [ ] Como administrador, crear, editar y eliminar una voz de una marcha de prueba
- [ ] Asignar componentes activos, cambiar el orden de titular/suplentes y quitar una asignación
- [ ] Confirmar que no se puede asignar una cuenta sin acceso activo de Componente
- [ ] Subir un PDF o audio permitido de menos de 25 MB y comprobar que el recurso aparece en la marcha
- [ ] Publicar una nueva versión y comprobar que la anterior queda en el historial y deja de ser la actual
- [ ] Comprobar que se rechazan archivos no admitidos, archivos de más de 25 MB y enlaces que no usen HTTPS
- [ ] Como componente, comprobar que sólo aparecen sus voces y recursos actuales autorizados
- [ ] Como visitante o componente no asignado, comprobar que no se pueden leer recursos ni descargar archivos privados
- [ ] Comprobar que una voz con recursos asociados no se puede eliminar hasta borrar esos recursos

## 9. Fase 3: actuaciones, repertorio por actuación y noticias

- [ ] Ejecutar `supabase/phase3_events_public_content.sql` después de las migraciones anteriores y confirmar `event_repertoire` y RLS
- [ ] Crear una actuación de prueba con fecha, hora, lugar y tipo personalizado
- [ ] Añadir marchas existentes y cambiar su orden; comprobar que cada detalle enlaza a su ficha original
- [ ] Quitar una marcha de la actuación y confirmar que su ficha y recursos siguen existiendo
- [ ] Probar vistas de mes, semana, día y lista; filtros por tipo, próximos, pasados y cancelados
- [ ] Abrir una ficha individual de actuación y revisar su repertorio, en móvil y escritorio
- [ ] Publicar una noticia de prueba destacada y otra normal; comprobar listado, categorías, búsqueda, imagen y página individual
- [ ] Probar compartir, noticias relacionadas y que un borrador/programación futura no aparezca públicamente
- [ ] Abrir una ruta inexistente directamente en GitHub Pages y comprobar la página 404 y la recuperación de rutas profundas
- [ ] Eliminar los registros de prueba sin tocar datos reales

## 10. Fase 4: herramientas internas

- [ ] Ejecutar `supabase/phase4_internal_tools.sql` después de las migraciones de roles y fases 2–3; comprobar tablas, RLS, RPCs y triggers
- [ ] Como Administrador, crear, editar y cancelar un ensayo de prueba; comprobar que no existe registro de asistencia y que los componentes activos reciben notificación
- [ ] Como componente, comprobar que puede consultar ensayos, pero no crearlos ni modificarlos
- [ ] Confirmar que cada cuenta solo lee y marca como leídas sus propias notificaciones, y que las preferencias se aplican a nuevos avisos
- [ ] Comprobar la paginación del historial y que el filtro de no leídas incluye avisos más antiguos
- [ ] En un proyecto de pruebas con cuentas de prueba, comprobar que el aviso privado respeta las preferencias; la interfaz lo envía a todos los componentes activos
- [ ] Como Administrador, comprobar que ve actividad; como Superadministrador, que ve además estadísticas, copias y mantenimiento
- [ ] Comprobar que la analítica agrega únicamente fecha, ruta pública y categoría de dispositivo, y excluye rutas privadas
- [ ] Activar mantenimiento y comprobar la página pública, el acceso a `/admin` y la limitación de GitHub Pages
- [ ] Configurar y ejecutar manualmente el workflow; verificar que el artefacto se cifra, que no aparece el volcado en texto plano y que el historial se actualiza
- [ ] Probar la restauración del respaldo en una base de pruebas vacía antes de considerar su uso en producción; no probar con datos reales de forma destructiva

## 11. Responsive y accesibilidad

- [ ] Probar en móvil
- [ ] Probar en tablet
- [ ] Probar en escritorio
- [ ] Comprobar navegación por teclado
- [ ] Revisar contraste y legibilidad
- [ ] Revisar que los formularios tengan etiquetas accesibles

## 12. SEO básico

- [ ] Verificar título de la página principal
- [ ] Revisar meta description
- [ ] Revisar og:title y og:description
- [ ] Confirmar que existe `robots.txt`
- [ ] Confirmar que existe `sitemap.xml`
- [ ] Confirmar que existe favicon

## 13. Despliegue provisional

- [ ] Comprobar que el repositorio está en GitHub
- [ ] Vincular proyecto de Cloudflare Pages
- [ ] Verificar la compilación correcta con `npm run build`
- [ ] Confirmar que la URL funciona
- [ ] Documentar que la publicación provisional no es permanente
