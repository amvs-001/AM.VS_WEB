import { FormEvent, useCallback, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

type AnalyticsItem = { path: string; views: number };
type AnalyticsDay = { day: string; views: number };
type AnalyticsDevice = { device: string; views: number };
type AnalyticsData = {
  totalViews: number;
  daily: AnalyticsDay[];
  topPages: AnalyticsItem[];
  topNews: AnalyticsItem[];
  topRepertoire: AnalyticsItem[];
  devices: AnalyticsDevice[];
};
type ActivityRow = {
  id: number;
  actor_id: string | null;
  accion: string;
  entidad: string;
  entidad_id: string | null;
  created_at: string;
};
type BackupRun = {
  workflow_run_id: string;
  estado: 'running' | 'succeeded' | 'failed';
  started_at: string;
  completed_at: string | null;
  artifact_name: string | null;
  error_summary: string | null;
};

function formatDate(value: string | null): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function AdminNoticeForm() {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [isSending, setIsSending] = useState(false);

  const submitNotice = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    if (!window.confirm('Enviar este aviso a todos los componentes activos que tengan habilitada esta categoría?')) return;

    setError('');
    setMessage('');
    setIsSending(true);
    const { data, error: sendError } = await supabase.rpc('send_private_notice', {
      p_titulo: title.trim(),
      p_mensaje: body.trim(),
      p_recipient_id: null,
    });
    if (sendError) {
      setError(`No se pudo enviar el aviso: ${sendError.message}`);
    } else {
      setMessage(`Aviso enviado a ${data ?? 0} componente(s).`);
      setTitle('');
      setBody('');
    }
    setIsSending(false);
  };

  return (
    <section className="admin-section" id="admin-private-notices">
      <h2>Aviso privado</h2>
      <p>Se envía dentro de la web a componentes activos; no se manda ningún correo.</p>
      <form className="admin-notice-form" onSubmit={(event) => void submitNotice(event)}>
        <label>
          Título
          <input required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label>
          Mensaje
          <textarea required maxLength={1200} rows={4} value={body} onChange={(event) => setBody(event.target.value)} />
        </label>
        {error ? <p className="error-text" role="alert">{error}</p> : null}
        {message ? <p className="success-message" role="status">{message}</p> : null}
        <button type="submit" className="button primary" disabled={isSending}>
          {isSending ? 'Enviando…' : 'Enviar a componentes activos'}
        </button>
      </form>
    </section>
  );
}

function ActivityPanel() {
  const [items, setItems] = useState<ActivityRow[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const loadActivity = useCallback(async () => {
    if (!supabase) {
      setError('Supabase no está configurado.');
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError('');
    const { data, error: loadError } = await supabase
      .from('activity_log')
      .select('id, actor_id, accion, entidad, entidad_id, created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    if (loadError) {
      setError(`No se pudo cargar el registro de actividad: ${loadError.message}`);
      setIsLoading(false);
      return;
    }

    const activity = (data ?? []) as ActivityRow[];
    setItems(activity);
    const actorIds = [...new Set(activity.flatMap((item) => item.actor_id ? [item.actor_id] : []))];
    if (actorIds.length) {
      const { data: profiles, error: profilesError } = await supabase
        .from('profiles')
        .select('id, nombre, apellidos')
        .in('id', actorIds);
      if (profilesError) {
        setError(`No se pudieron cargar los nombres de los usuarios: ${profilesError.message}`);
      } else {
        setNames(Object.fromEntries((profiles ?? []).map((profile) => [
          profile.id,
          `${profile.nombre ?? ''} ${profile.apellidos ?? ''}`.trim(),
        ])));
      }
    } else {
      setNames({});
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadActivity();
  }, [loadActivity]);

  return (
    <section className="admin-section" id="admin-activity">
      <div className="admin-section-heading">
        <div>
          <h2>Registro de actividad</h2>
          <p>Últimos 100 cambios administrativos. No se guardan contraseñas ni valores de campos.</p>
        </div>
        <button type="button" className="button secondary" onClick={() => void loadActivity()}>Actualizar</button>
      </div>
      {error ? <p className="error-text" role="alert">{error}</p> : null}
      {isLoading ? <p role="status">Cargando actividad…</p> : null}
      {!isLoading && !items.length ? <p className="empty-state">Todavía no hay actividad registrada.</p> : null}
      {items.length ? (
        <div className="activity-table-wrap">
          <table className="activity-table">
            <thead>
              <tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Elemento</th></tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>{formatDate(item.created_at)}</td>
                  <td>{item.actor_id ? names[item.actor_id] || `${item.actor_id.slice(0, 8)}…` : 'Sistema'}</td>
                  <td>{item.accion}</td>
                  <td>{item.entidad}{item.entidad_id ? ` · ${item.entidad_id}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

function MaintenancePanel({
  enabled,
  initialMessage,
  onSaved,
}: {
  enabled: boolean;
  initialMessage: string;
  onSaved: () => void;
}) {
  const [isEnabled, setIsEnabled] = useState(enabled);
  const [message, setMessage] = useState(initialMessage);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    setIsEnabled(enabled);
    setMessage(initialMessage);
  }, [enabled, initialMessage]);

  const save = async () => {
    if (!supabase) return;
    setError('');
    setSuccess('');
    setIsSaving(true);
    const { error: saveError } = await supabase
      .from('site_settings')
      .upsert([
        { clave: 'maintenance_mode', valor: String(isEnabled), updated_at: new Date().toISOString() },
        { clave: 'maintenance_message', valor: message.trim(), updated_at: new Date().toISOString() },
      ], { onConflict: 'clave' });
    if (saveError) {
      setError(`No se pudo guardar el modo mantenimiento: ${saveError.message}`);
    } else {
      setSuccess('Configuración guardada. La página puede tardar unos segundos en reflejar el cambio.');
      onSaved();
    }
    setIsSaving(false);
  };

  return (
    <section className="admin-section" id="admin-maintenance">
      <h2>Modo mantenimiento</h2>
      <p>Oculta las rutas públicas y mantiene disponible el acceso administrativo. GitHub Pages no permite bloquear la descarga de archivos estáticos: esto no es una barrera de seguridad.</p>
      <label className="maintenance-toggle">
        <input type="checkbox" checked={isEnabled} onChange={(event) => setIsEnabled(event.target.checked)} />
        <span>Mostrar página de mantenimiento al público</span>
      </label>
      <label>
        Mensaje público
        <textarea rows={3} maxLength={500} value={message} onChange={(event) => setMessage(event.target.value)} />
      </label>
      {error ? <p className="error-text" role="alert">{error}</p> : null}
      {success ? <p className="success-message" role="status">{success}</p> : null}
      <button type="button" className="button primary" disabled={isSaving} onClick={() => void save()}>
        {isSaving ? 'Guardando…' : 'Guardar mantenimiento'}
      </button>
    </section>
  );
}

function AnalyticsPanel() {
  const [days, setDays] = useState(30);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(async (period: number) => {
    if (!supabase) {
      setError('Supabase no está configurado.');
      return;
    }
    setIsLoading(true);
    setError('');
    const { data, error: loadError } = await supabase.rpc('get_site_analytics', { p_days: period });
    if (loadError) {
      setError(`No se pudieron cargar las estadísticas: ${loadError.message}`);
      setAnalytics(null);
    } else {
      setAnalytics(data as AnalyticsData);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadAnalytics(days);
  }, [days, loadAnalytics]);

  const maximumDailyViews = Math.max(1, ...(analytics?.daily.map((item) => item.views) ?? []));
  const maximumDeviceViews = Math.max(1, ...(analytics?.devices.map((item) => item.views) ?? []));

  const renderRanking = (title: string, rows: AnalyticsItem[]) => (
    <section className="analytics-ranking">
      <h3>{title}</h3>
      {rows.length ? (
        <ol>
          {rows.map((row) => (
            <li key={row.path}>
              <span>{row.path}</span>
              <strong>{row.views}</strong>
            </li>
          ))}
        </ol>
      ) : <p className="empty-state">Sin vistas registradas en este periodo.</p>}
    </section>
  );

  return (
    <section className="admin-section" id="admin-analytics">
      <div className="admin-section-heading">
        <div>
          <h2>Estadísticas de uso</h2>
          <p>Son vistas agregadas, no visitantes únicos. No se guardan IP, correo, identificadores ni parámetros de URL.</p>
        </div>
        <label>
          Periodo
          <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
            {[7, 30, 90, 365].map((period) => <option key={period} value={period}>{period} días</option>)}
          </select>
        </label>
      </div>
      {error ? <p className="error-text" role="alert">{error}</p> : null}
      {isLoading ? <p role="status">Cargando estadísticas…</p> : null}
      {analytics ? (
        <>
          <div className="admin-summary">
            <div className="summary-card"><span>Vistas en {days} días</span><strong>{analytics.totalViews}</strong></div>
            <div className="summary-card"><span>Días con actividad</span><strong>{analytics.daily.length}</strong></div>
          </div>
          <div className="analytics-grid">
            <section className="analytics-ranking">
              <h3>Evolución diaria</h3>
              {analytics.daily.length ? (
                <ol className="analytics-bars">
                  {analytics.daily.map((item) => (
                    <li key={item.day}>
                      <time dateTime={item.day}>{new Date(`${item.day}T12:00:00`).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })}</time>
                      <span className="analytics-bar-track"><span style={{ width: `${Math.max(2, (item.views / maximumDailyViews) * 100)}%` }} /></span>
                      <strong>{item.views}</strong>
                    </li>
                  ))}
                </ol>
              ) : <p className="empty-state">No hay vistas registradas todavía.</p>}
            </section>
            {renderRanking('Páginas más consultadas', analytics.topPages)}
            {renderRanking('Noticias más consultadas', analytics.topNews)}
            {renderRanking('Marchas más consultadas', analytics.topRepertoire)}
            <section className="analytics-ranking">
              <h3>Dispositivo estimado</h3>
              {analytics.devices.map((item) => (
                <div className="analytics-device" key={item.device}>
                  <span>{item.device}</span>
                  <span className="analytics-bar-track"><span style={{ width: `${Math.max(2, (item.views / maximumDeviceViews) * 100)}%` }} /></span>
                  <strong>{item.views}</strong>
                </div>
              ))}
            </section>
          </div>
        </>
      ) : null}
    </section>
  );
}

function SuperadminStatus({ enabled }: { enabled: boolean }) {
  const [connection, setConnection] = useState<'checking' | 'online' | 'offline'>('checking');
  const [connectionError, setConnectionError] = useState('');
  const [serviceWorker, setServiceWorker] = useState('Comprobando…');
  const [backups, setBackups] = useState<BackupRun[]>([]);
  const [backupError, setBackupError] = useState('');
  const [isLoadingBackups, setIsLoadingBackups] = useState(true);

  const checkStatus = useCallback(async () => {
    if (!supabase) {
      setConnection('offline');
      setConnectionError('Supabase no está configurado.');
      setServiceWorker('No disponible');
      setIsLoadingBackups(false);
      return;
    }
    setConnection('checking');
    setConnectionError('');
    const { error: pingError } = await supabase.from('site_settings').select('clave').limit(1);
    setConnection(pingError ? 'offline' : 'online');
    setConnectionError(pingError?.message ?? '');

    if ('serviceWorker' in navigator) {
      try {
        const registration = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
        setServiceWorker(registration?.active ? 'Activo' : 'Sin registro activo');
      } catch (error) {
        console.error('No se pudo consultar el service worker:', error);
        setServiceWorker('No se pudo comprobar');
      }
    } else {
      setServiceWorker('No compatible con este navegador');
    }
  }, []);

  const loadBackups = useCallback(async () => {
    if (!supabase) {
      setBackupError('Supabase no está configurado.');
      setIsLoadingBackups(false);
      return;
    }
    setBackupError('');
    setIsLoadingBackups(true);
    const { data, error: loadError } = await supabase
      .from('backup_runs')
      .select('workflow_run_id, estado, started_at, completed_at, artifact_name, error_summary')
      .order('started_at', { ascending: false })
      .limit(3);
    if (loadError) {
      setBackupError(`No se pudo consultar el historial de copias: ${loadError.message}`);
    } else {
      setBackups((data ?? []) as BackupRun[]);
    }
    setIsLoadingBackups(false);
  }, []);

  useEffect(() => {
    void checkStatus();
    void loadBackups();
  }, [checkStatus, loadBackups]);

  return (
      <section className="admin-section" id="admin-system-status">
        <div className="admin-section-heading">
          <div>
            <h2>Estado del sistema</h2>
            <p>Información disponible sin exponer claves administrativas en el navegador.</p>
          </div>
          <button type="button" className="button secondary" onClick={() => { void checkStatus(); void loadBackups(); }}>
            Actualizar estado
          </button>
        </div>
        <div className="system-status-grid">
          <div className="summary-card">
            <span>Conexión Supabase</span>
            <strong>{connection === 'checking' ? 'Comprobando…' : connection === 'online' ? 'Disponible' : 'No disponible'}</strong>
            {connectionError ? <small className="error-text">{connectionError}</small> : null}
          </div>
          <div className="summary-card"><span>Service worker PWA</span><strong>{serviceWorker}</strong></div>
          <div className="summary-card">
            <span>Uso de almacenamiento</span>
            <strong>No disponible desde el cliente web</strong>
            <small>Consúltalo en el panel de Supabase; no se usa una clave de servicio en el navegador.</small>
          </div>
          <div className="summary-card"><span>Modo mantenimiento</span><strong>{enabled ? 'Activo' : 'Inactivo'}</strong></div>
        </div>
        <h3>Últimas copias de seguridad</h3>
        {backupError ? <p className="error-text" role="alert">{backupError}</p> : null}
        {isLoadingBackups ? <p role="status">Consultando historial…</p> : null}
        {!isLoadingBackups && backups.length === 0 ? <p className="empty-state">No hay ejecuciones registradas. Configura los secretos del workflow para activar las copias.</p> : null}
        {backups.length ? (
          <ul className="backup-run-list">
            {backups.map((backup) => (
              <li key={backup.workflow_run_id}>
                <strong>{backup.estado}</strong>
                <span>{formatDate(backup.started_at)}</span>
                <span>{backup.artifact_name || `Ejecución ${backup.workflow_run_id}`}</span>
                {backup.error_summary ? <small>{backup.error_summary}</small> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
  );
}

export default function AdminOperations({
  section,
  role,
  maintenanceMode,
  maintenanceMessage,
  onSettingsUpdated,
}: {
  section: 'notice' | 'activity' | 'status' | 'analytics' | 'maintenance';
  role: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  onSettingsUpdated: () => void;
}) {
  if (!isSupabaseConfigured) return null;

  const isAdmin = role === 'Administrador' || role === 'Superadministrador';
  const isSuperadmin = role === 'Superadministrador';
  if ((section === 'notice' || section === 'activity') && !isAdmin) {
    return <p className="admin-permission-notice">Esta herramienta requiere rol de Administración.</p>;
  }
  if ((section === 'status' || section === 'analytics' || section === 'maintenance') && !isSuperadmin) {
    return <p className="admin-permission-notice">Esta herramienta requiere rol de Superadministración.</p>;
  }

  if (section === 'notice') return <AdminNoticeForm />;
  if (section === 'activity') return <ActivityPanel />;
  if (section === 'status') return <SuperadminStatus enabled={maintenanceMode} />;
  if (section === 'analytics') return <AnalyticsPanel />;
  return (
    <MaintenancePanel
      enabled={maintenanceMode}
      initialMessage={maintenanceMessage}
      onSaved={onSettingsUpdated}
    />
  );
}
