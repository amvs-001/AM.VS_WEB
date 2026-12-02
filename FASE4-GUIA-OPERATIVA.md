# Fase 4: herramientas internas

## Antes de activarla

1. Confirma que las migraciones base, roles, gestión musical (Fase 2) y agenda/contenido público (Fase 3) ya están aplicadas.
2. Revisa `supabase/phase4_internal_tools.sql` y ejecútalo una sola vez en el SQL Editor del proyecto Supabase correcto.
3. Comprueba en Table Editor que existen `rehearsals`, `notifications`, `notification_preferences`, `activity_log`, `site_analytics_daily` y `backup_runs`. Comprueba también las políticas RLS y las funciones `record_public_page_view`, `get_site_analytics` y `send_private_notice`.
4. No actives mantenimiento ni envíes avisos reales durante las pruebas iniciales; usa cuentas y registros de prueba identificados.

La migración requiere las columnas y funciones de permisos de las fases anteriores. Si falla, no continúes con el uso de estas pantallas: conserva el mensaje de error y corrige el esquema antes de volver a ejecutarla.

## Qué incluye

- **Ensayos:** los administradores crean, editan y cancelan ensayos; los componentes activos pueden consultarlos. Las cancelaciones conservan el registro. No se toma asistencia.
- **Notificaciones:** avisos dentro de la web sobre noticias, agenda, ensayos, asignaciones y recursos; la web se actualiza en tiempo real y permite habilitar push por dispositivo. El push requiere la configuración descrita en [GUIA-NOTIFICACIONES-PUSH.md](./GUIA-NOTIFICACIONES-PUSH.md). Cada usuario controla sus preferencias y solo puede consultar sus propios avisos.
- **Avisos privados:** desde Administración se envía un aviso a todos los componentes activos; se respetan las preferencias de la categoría privada. Prueba esta opción en un proyecto con cuentas de prueba antes de usarla en producción.
- **Actividad:** se registran actor, operación, tabla, identificador y hora, no los valores completos de los registros. La interfaz muestra hasta 100 cambios recientes.
- **Estadísticas:** el panel de Superadministración muestra vistas agregadas por día, ruta pública y categoría estimada de dispositivo. No son visitantes únicos ni métricas protegidas contra abuso; interpreta los datos como orientativos. No se guardan IP, usuario, correo, identificadores ni parámetros de URL en la tabla analítica.
- **Estado y mantenimiento:** el panel no usa claves administrativas del lado del cliente. El mantenimiento oculta la interfaz pública y deja `/admin` disponible.
- **Respaldos:** el workflow crea un dump del esquema `public`, lo cifra con `age` y sube el archivo cifrado como artefacto de GitHub Actions. No incluye los objetos ni archivos multimedia de Supabase Storage, y no restaura automáticamente.

## Configurar los respaldos cifrados

Genera una identidad `age` en un equipo de confianza y guarda el archivo privado fuera del repositorio:

```sh
age-keygen -o age-identity.txt
```

La salida contiene una línea `# public key: age1...`. Copia solo esa clave pública a **GitHub → Settings → Secrets and variables → Actions → Variables** como `AGE_RECIPIENT`. No publiques ni subas `age-identity.txt`; conserva una copia protegida fuera de GitHub y del repositorio. Sin esa identidad no se podrán descifrar las copias.

En **Settings → Secrets and variables → Actions → Secrets**, crea `SUPABASE_DB_URL` con una cadena de conexión PostgreSQL del proyecto, con SSL habilitado. Usa conexión directa o un pooler de sesión; evita el pooler de transacciones para `pg_dump`. La contraseña forma parte del secreto y no debe escribirse en archivos del repositorio.

El workflow `.github/workflows/backup-public-db.yml` se ejecuta el día 1 de cada mes a las 04:00 UTC y también se puede lanzar manualmente desde la pestaña **Actions**. Conserva como máximo tres artefactos cifrados recientes y cada uno caduca a los 90 días. El job registra su estado en `backup_runs`; si una ejecución falla, revisa los logs del workflow y la conexión antes de volver a lanzarla.

## Restauración manual

Haz primero la restauración en un proyecto Supabase de pruebas vacío. Descarga el artefacto cifrado desde la ejecución correspondiente y, en un equipo seguro que tenga `age` y las herramientas PostgreSQL instaladas, ejecuta:

```sh
age --decrypt --identity age-identity.txt --output amvs-public-db.dump amvs-public-db-<fecha>-<ejecucion>.dump.age
pg_restore --list amvs-public-db.dump
pg_restore --no-owner --no-acl --dbname="<URL_DE_LA_BASE_DE_PRUEBAS>" amvs-public-db.dump
```

`pg_restore` puede informar incompatibilidades por extensiones, roles o diferencias de versión entre proyectos. Revisa todos los errores y valida tablas, RLS y datos antes de dar la restauración por correcta. No uses `--clean` ni apuntes a producción sin una autorización explícita, una copia reciente y un procedimiento de recuperación revisado. El workflow no ejecuta restauraciones.

## Límites importantes

- GitHub Pages publica archivos estáticos: el modo mantenimiento solo cambia la interfaz. No bloquea la descarga de esos archivos ni reemplaza RLS y políticas de Supabase.
- El estado de almacenamiento se consulta en el panel de Supabase; no se expone una clave `service_role` al navegador.
- La analítica es agregada y anónima en la tabla, pero el proveedor puede procesar datos técnicos de las solicitudes según sus políticas. Los conteos públicos pueden manipularse y no deben usarse como auditoría.
- El código de notificaciones push está implementado, pero no se activa hasta aplicar `supabase/phase4_push_notifications.sql`, desplegar la función `push-dispatch` y configurar claves/secrets en Supabase y la clave pública de GitHub Pages. Consulta [GUIA-NOTIFICACIONES-PUSH.md](./GUIA-NOTIFICACIONES-PUSH.md); no confundas el consentimiento por dispositivo con una garantía de entrega.
- Una noticia programada para el futuro no genera un aviso al llegar su hora: las notificaciones se crean al cambiar filas, no mediante una tarea programada.
- Las copias contienen datos del esquema público, que pueden incluir datos personales. El cifrado y la custodia segura de la identidad privada son obligatorios; el artefacto cifrado no sustituye las políticas de retención ni una prueba de restauración.
