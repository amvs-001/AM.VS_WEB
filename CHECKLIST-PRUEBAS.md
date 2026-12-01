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

## 9. Responsive y accesibilidad

- [ ] Probar en móvil
- [ ] Probar en tablet
- [ ] Probar en escritorio
- [ ] Comprobar navegación por teclado
- [ ] Revisar contraste y legibilidad
- [ ] Revisar que los formularios tengan etiquetas accesibles

## 10. SEO básico

- [ ] Verificar título de la página principal
- [ ] Revisar meta description
- [ ] Revisar og:title y og:description
- [ ] Confirmar que existe `robots.txt`
- [ ] Confirmar que existe `sitemap.xml`
- [ ] Confirmar que existe favicon

## 11. Despliegue provisional

- [ ] Comprobar que el repositorio está en GitHub
- [ ] Vincular proyecto de Cloudflare Pages
- [ ] Verificar la compilación correcta con `npm run build`
- [ ] Confirmar que la URL funciona
- [ ] Documentar que la publicación provisional no es permanente
