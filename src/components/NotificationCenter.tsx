import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

type NotificationType =
  | 'news'
  | 'event'
  | 'agenda_change'
  | 'rehearsal'
  | 'private'
  | 'music_assignment'
  | 'music_resource';

type NotificationRow = {
  id: string;
  tipo: NotificationType;
  titulo: string;
  mensaje: string;
  path: string;
  leida_at: string | null;
  created_at: string;
};

const pageSize = 40;
const preferenceOptions: Array<{ type: NotificationType; label: string }> = [
  { type: 'news', label: 'Noticias nuevas' },
  { type: 'event', label: 'Actuaciones anunciadas' },
  { type: 'agenda_change', label: 'Cambios de agenda' },
  { type: 'rehearsal', label: 'Ensayos' },
  { type: 'private', label: 'Avisos privados' },
  { type: 'music_assignment', label: 'Asignaciones musicales' },
  { type: 'music_resource', label: 'Partituras y recursos' },
];

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

export default function NotificationCenter({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [preferences, setPreferences] = useState<Partial<Record<NotificationType, boolean>>>({});
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const offsetRef = useRef(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadNotifications = useCallback(async (append = false) => {
    if (!supabase) {
      setError('Supabase no está configurado.');
      setIsLoading(false);
      return;
    }

    const nextOffset = append ? offsetRef.current : 0;
    if (append) setIsLoadingMore(true);
    else setIsLoading(true);
    setError('');

    let notificationsQuery = supabase
      .from('notifications')
      .select('id, tipo, titulo, mensaje, path, leida_at, created_at')
      .eq('recipient_id', userId);
    if (filter === 'unread') notificationsQuery = notificationsQuery.is('leida_at', null);

    const [notificationsResponse, preferencesResponse, countResponse] = await Promise.all([
      notificationsQuery
        .order('created_at', { ascending: false })
        .range(nextOffset, nextOffset + pageSize - 1),
      supabase
        .from('notification_preferences')
        .select('tipo, enabled')
        .eq('user_id', userId),
      supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('recipient_id', userId)
        .is('leida_at', null),
    ]);

    const failure = notificationsResponse.error ?? preferencesResponse.error ?? countResponse.error;
    if (failure) {
      setError(`No se pudieron cargar los avisos: ${failure.message}`);
      setIsLoading(false);
      setIsLoadingMore(false);
      return;
    }

    const loaded = (notificationsResponse.data ?? []) as NotificationRow[];
    setNotifications((current) => append ? [...current, ...loaded] : loaded);
    setHasMore(loaded.length === pageSize);
    offsetRef.current = nextOffset + loaded.length;
    setUnreadCount(countResponse.count ?? 0);
    setPreferences(Object.fromEntries(
      (preferencesResponse.data ?? []).map((preference) => [preference.tipo, preference.enabled]),
    ) as Partial<Record<NotificationType, boolean>>);
    setIsLoading(false);
    setIsLoadingMore(false);
  }, [filter, userId]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const visibleNotifications = useMemo(
    () => filter === 'unread' ? notifications.filter((notification) => !notification.leida_at) : notifications,
    [filter, notifications],
  );

  const markRead = async (notification: NotificationRow) => {
    if (!supabase || notification.leida_at) return;
    const readAt = new Date().toISOString();
    const { error: updateError } = await supabase
      .from('notifications')
      .update({ leida_at: readAt })
      .eq('id', notification.id)
      .is('leida_at', null);
    if (updateError) {
      setError(`No se pudo marcar el aviso como leído: ${updateError.message}`);
      return;
    }
    setNotifications((current) => current.map((item) =>
      item.id === notification.id ? { ...item, leida_at: readAt } : item,
    ));
    setUnreadCount((current) => Math.max(0, current - 1));
  };

  const markAllRead = async () => {
    if (!supabase || unreadCount === 0) return;
    const readAt = new Date().toISOString();
    setError('');
    const { error: updateError } = await supabase
      .from('notifications')
      .update({ leida_at: readAt })
      .eq('recipient_id', userId)
      .is('leida_at', null);
    if (updateError) {
      setError(`No se pudieron marcar todos los avisos: ${updateError.message}`);
      return;
    }
    setNotifications((current) => current.map((item) => item.leida_at ? item : { ...item, leida_at: readAt }));
    setUnreadCount(0);
    setMessage('Todos los avisos se han marcado como leídos.');
  };

  const updatePreference = async (type: NotificationType, enabled: boolean) => {
    if (!supabase) return;
    setError('');
    setMessage('');
    const { error: updateError } = await supabase
      .from('notification_preferences')
      .upsert(
        { user_id: userId, tipo: type, enabled, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,tipo' },
      );
    if (updateError) {
      setError(`No se pudo guardar la preferencia: ${updateError.message}`);
      return;
    }
    setPreferences((current) => ({ ...current, [type]: enabled }));
    setMessage('Preferencia guardada.');
  };

  const openNotification = async (notification: NotificationRow) => {
    await markRead(notification);
    navigate(notification.path);
  };

  return (
    <section className="admin-section notification-center" id="admin-notifications">
      <div className="notification-heading">
        <div>
          <h2>Centro de notificaciones</h2>
          <p>{unreadCount} aviso{unreadCount === 1 ? '' : 's'} sin leer</p>
        </div>
        <button type="button" className="button secondary" onClick={() => void loadNotifications()}>
          Actualizar
        </button>
      </div>

      <details className="notification-preferences">
        <summary>Preferencias de avisos</summary>
        <div className="notification-preference-list">
          {preferenceOptions.map((option) => (
            <label key={option.type}>
              <input
                type="checkbox"
                checked={preferences[option.type] ?? true}
                onChange={(event) => void updatePreference(option.type, event.target.checked)}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
      </details>

      <div className="notification-toolbar">
        <label>
          Mostrar
          <select value={filter} onChange={(event) => setFilter(event.target.value as 'all' | 'unread')}>
            <option value="all">Todo el historial</option>
            <option value="unread">Sin leer</option>
          </select>
        </label>
        <button type="button" className="button secondary" disabled={unreadCount === 0} onClick={() => void markAllRead()}>
          Marcar todo como leído
        </button>
      </div>

      {error ? <p className="error-text" role="alert">{error}</p> : null}
      {message ? <p className="success-message" role="status">{message}</p> : null}
      {isLoading ? <p role="status">Cargando notificaciones…</p> : null}
      {!isLoading && visibleNotifications.length === 0 ? (
        <p className="empty-state">{filter === 'unread' ? 'No tienes avisos sin leer.' : 'Todavía no tienes notificaciones.'}</p>
      ) : null}

      <ul className="notification-list">
        {visibleNotifications.map((notification) => (
          <li className={notification.leida_at ? 'notification-item' : 'notification-item is-unread'} key={notification.id}>
            <button type="button" className="notification-open" onClick={() => void openNotification(notification)}>
              <span className="notification-title">{notification.titulo}</span>
              {notification.mensaje ? <span>{notification.mensaje}</span> : null}
              <time dateTime={notification.created_at}>{formatDate(notification.created_at)}</time>
            </button>
            {!notification.leida_at ? (
              <button
                type="button"
                className="notification-mark-read"
                aria-label={`Marcar como leído: ${notification.titulo}`}
                onClick={() => void markRead(notification)}
              >
                Marcar leído
              </button>
            ) : null}
          </li>
        ))}
      </ul>

      {hasMore ? (
        <button type="button" className="button secondary" disabled={isLoadingMore} onClick={() => void loadNotifications(true)}>
          {isLoadingMore ? 'Cargando…' : 'Cargar más avisos'}
        </button>
      ) : null}
    </section>
  );
}
