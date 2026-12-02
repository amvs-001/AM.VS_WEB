# Notificaciones web y push de AM VS

El centro de notificaciones se actualiza mediante Supabase Realtime. Las notificaciones push se muestran mediante el service worker aunque la página no esté abierta, cuando el navegador y el sistema operativo lo permiten. No son notificaciones de una aplicación nativa y no se garantiza la entrega en todos los dispositivos.

## Requisitos

- La Fase 4 ya debe estar aplicada y la web debe usar HTTPS.
- Para iPhone/iPad, iOS 16.4 o posterior y la web añadida a la pantalla de inicio; el permiso debe solicitarse desde esa web instalada.
- Supabase CLI instalado y autenticado, con este proyecto enlazado (`supabase link --project-ref <project-ref>`).
- No despliegues esta configuración a producción hasta revisar el proyecto y probarla con una cuenta de prueba.

## 1. Crear las claves VAPID

En un equipo de confianza, ejecuta:

```powershell
npx --yes web-push@3.6.7 generate-vapid-keys
```

Conserva la clave privada fuera del repositorio. En Supabase Dashboard, abre **Edge Functions → Secrets** y añade `AMVS_VAPID_PUBLIC_KEY`, `AMVS_VAPID_PRIVATE_KEY` y `AMVS_VAPID_SUBJECT`. También puedes configurar los valores localmente con el CLI:

```powershell
supabase secrets set AMVS_VAPID_PUBLIC_KEY="<clave-publica>" AMVS_VAPID_PRIVATE_KEY="<clave-privada>" AMVS_VAPID_SUBJECT="mailto:correo-que-controlas"
```

`AMVS_VAPID_SUBJECT` debe ser un URI `mailto:` o `https:` válido. Nunca pongas la clave privada en `.env`, GitHub Pages, variables `VITE_*`, SQL ni en el código cliente.

## 2. Crear el secreto de despacho

Genera un token aleatorio en PowerShell y guárdalo localmente:

```powershell
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$token = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
supabase secrets set AMVS_PUSH_DISPATCH_TOKEN=$token
```

El mismo token debe añadirse como `AMVS_PUSH_DISPATCH_TOKEN` en **Edge Functions → Secrets** (si no usaste el CLI, guárdalo desde el Dashboard). No publiques el valor de `$token`.

En Supabase Dashboard, abre **Database → Vault** y crea dos secretos con estos nombres exactos:

- `amvs_push_dispatch_url`: `https://<project-ref>.supabase.co/functions/v1/push-dispatch`
- `amvs_push_dispatch_token`: el valor local de `$token`

No pegues el token en el chat ni lo guardes en el repositorio. El token de Vault debe coincidir con `AMVS_PUSH_DISPATCH_TOKEN`.

## 3. Desplegar la función y aplicar el esquema

Con el proyecto enlazado y los secrets anteriores configurados:

```powershell
supabase functions deploy push-dispatch
```

Revisa `supabase/phase4_push_notifications.sql` y ejecútalo una vez en el SQL Editor del proyecto correcto. Añade las tablas de suscripciones y la cola privada, activa el despacho periódico y habilita Realtime para `notifications`. La tabla de cola no es accesible para usuarios autenticados; sus trabajos se reclaman con una función reservada al rol de servicio.

En Table Editor comprueba que existen `push_subscriptions` y `notification_push_queue`. En **Integrations → Cron**, comprueba que existe `amvs-push-notification-dispatch` y que no acumula errores. La cola conserva los errores de envío, reintenta con espera creciente hasta cinco veces y elimina sus registros antiguos. El estado `accepted` significa que el servicio push aceptó el mensaje, no confirma que el sistema operativo lo haya mostrado.

## 4. Publicar la clave pública en la web

`VITE_VAPID_PUBLIC_KEY` no es secreta. Añádela:

- En GitHub, en **Settings → Secrets and variables → Actions → Variables**, crea `VITE_VAPID_PUBLIC_KEY` con la clave pública VAPID.
- Para desarrollo local, añade `VITE_VAPID_PUBLIC_KEY=<clave-publica>` al `.env` ignorado por Git.

Vuelve a ejecutar el workflow **Deploy to GitHub Pages**. El centro de notificaciones mostrará un control para que cada persona active o desactive ese dispositivo; el permiso se solicita únicamente después de pulsar **Activar en este dispositivo**. Las preferencias de categorías existentes siguen decidiendo qué notificaciones se crean.

## 5. Prueba controlada

1. Usa una cuenta de prueba e inicia sesión en la web publicada por HTTPS.
2. Desde el centro de notificaciones, activa push en un único dispositivo y acepta el permiso del navegador.
3. Genera una notificación normal destinada a esa cuenta, por ejemplo, una asignación de prueba.
4. Comprueba que aparece en el centro web y, con la pestaña cerrada, en el sistema operativo.
5. Pulsa la notificación y verifica que abre la ruta correspondiente dentro de AM VS.
6. Desactiva el dispositivo y comprueba que deja de recibir push; la notificación dentro de la web sigue disponible.

Los avisos privados usan un título y cuerpo genéricos en la pantalla bloqueada; el contenido se consulta al abrir AM VS. Los proveedores, permisos, ahorro de batería y políticas del navegador pueden retrasar o impedir una entrega. Los endpoints de suscripción funcionan como credenciales y se guardan únicamente en la tabla protegida por RLS; no los exportes ni los incluyas en logs. El token de despacho se incluye temporalmente en las cabeceras de `pg_net` mientras espera envío: limita el acceso directo a la base de datos a personas y servicios de confianza y no uses una clave con permisos más amplios.
