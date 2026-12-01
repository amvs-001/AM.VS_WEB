import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';

type RehearsalStatus = 'programado' | 'cancelado';
type Rehearsal = {
  id: string;
  titulo: string;
  descripcion: string;
  starts_at: string;
  lugar: string;
  estado: RehearsalStatus;
  created_at: string;
};
type RehearsalFilter = 'upcoming' | 'past' | 'cancelled';

function toLocalDateTime(value?: string): string {
  const date = value ? new Date(value) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  if (!Number.isFinite(date.getTime())) return '';
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  if (!value) date.setHours(19, 30, 0, 0);
  return date.toISOString().slice(0, 16);
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'full',
    timeStyle: 'short',
  }).format(new Date(value));
}

const filters: Array<{ value: RehearsalFilter; label: string }> = [
  { value: 'upcoming', label: 'Próximos' },
  { value: 'past', label: 'Anteriores' },
  { value: 'cancelled', label: 'Cancelados' },
];

export default function RehearsalManager({ canManage }: { canManage: boolean }) {
  const [rehearsals, setRehearsals] = useState<Rehearsal[]>([]);
  const [filter, setFilter] = useState<RehearsalFilter>('upcoming');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startsAt, setStartsAt] = useState(() => toLocalDateTime());
  const [venue, setVenue] = useState('');
  const [status, setStatus] = useState<RehearsalStatus>('programado');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadRehearsals = useCallback(async () => {
    if (!supabase) {
      setError('Supabase no está configurado.');
      setIsLoading(false);
      return;
    }

    setError('');
    const { data, error: loadError } = await supabase
      .from('rehearsals')
      .select('id, titulo, descripcion, starts_at, lugar, estado, created_at')
      .order('starts_at', { ascending: true })
      .limit(500);

    if (loadError) {
      setError(`No se pudieron cargar los ensayos: ${loadError.message}`);
      setIsLoading(false);
      return;
    }

    setRehearsals((data ?? []) as Rehearsal[]);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadRehearsals();
  }, [loadRehearsals]);

  const visibleRehearsals = useMemo(() => {
    const now = Date.now();
    return rehearsals
      .filter((rehearsal) => {
        if (filter === 'cancelled') return rehearsal.estado === 'cancelado';
        if (rehearsal.estado !== 'programado') return false;
        const isUpcoming = new Date(rehearsal.starts_at).getTime() >= now;
        return filter === 'upcoming' ? isUpcoming : !isUpcoming;
      })
      .sort((left, right) => {
        const difference = new Date(left.starts_at).getTime() - new Date(right.starts_at).getTime();
        return filter === 'past' ? -difference : difference;
      });
  }, [filter, rehearsals]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setStartsAt(toLocalDateTime());
    setVenue('');
    setStatus('programado');
  };

  const editRehearsal = (rehearsal: Rehearsal) => {
    setEditingId(rehearsal.id);
    setTitle(rehearsal.titulo);
    setDescription(rehearsal.descripcion);
    setStartsAt(toLocalDateTime(rehearsal.starts_at));
    setVenue(rehearsal.lugar);
    setStatus(rehearsal.estado);
    setMessage('');
  };

  const saveRehearsal = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;

    const startsAtDate = new Date(startsAt);
    if (!Number.isFinite(startsAtDate.getTime())) {
      setError('Indica una fecha y hora válidas.');
      return;
    }

    setIsSaving(true);
    setError('');
    setMessage('');
    const payload = {
      titulo: title.trim(),
      descripcion: description.trim(),
      starts_at: startsAtDate.toISOString(),
      lugar: venue.trim(),
      estado: status,
      updated_at: new Date().toISOString(),
    };
    let response;
    if (editingId) {
      response = await supabase.from('rehearsals').update(payload).eq('id', editingId);
    } else {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        setError(`No se pudo verificar la sesión antes de crear el ensayo: ${userError?.message ?? 'sesión no disponible'}`);
        setIsSaving(false);
        return;
      }
      response = await supabase.from('rehearsals').insert({
        ...payload,
        created_by: userData.user.id,
      });
    }

    if (response.error) {
      setError(`No se pudo guardar el ensayo: ${response.error.message}`);
    } else {
      resetForm();
      setMessage(editingId ? 'Ensayo actualizado.' : 'Ensayo creado.');
      await loadRehearsals();
    }
    setIsSaving(false);
  };

  const cancelRehearsal = async (rehearsal: Rehearsal) => {
    if (!supabase) return;
    if (!window.confirm(`¿Cancelar el ensayo «${rehearsal.titulo}»? Se avisará a los componentes.`)) return;

    setError('');
    setMessage('');
    const { error: updateError } = await supabase
      .from('rehearsals')
      .update({ estado: 'cancelado', updated_at: new Date().toISOString() })
      .eq('id', rehearsal.id);
    if (updateError) {
      setError(`No se pudo cancelar el ensayo: ${updateError.message}`);
      return;
    }

    setMessage('Ensayo cancelado; se han generado los avisos configurados.');
    await loadRehearsals();
  };

  return (
    <section className="admin-section" id="admin-rehearsals">
      <h2>Ensayos</h2>
      <p>Consulta la agenda interna. Los ensayos anteriores se conservan; no se registra asistencia.</p>
      {canManage ? (
        <form className="rehearsal-form" onSubmit={(event) => void saveRehearsal(event)}>
          <h3>{editingId ? 'Editar ensayo' : 'Crear ensayo'}</h3>
          <div className="field-grid">
            <label>
              Título
              <input required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <label>
              Fecha y hora
              <input required type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} />
            </label>
            <label>
              Lugar
              <input required maxLength={160} value={venue} onChange={(event) => setVenue(event.target.value)} />
            </label>
            {editingId ? (
              <label>
                Estado
                <select value={status} onChange={(event) => setStatus(event.target.value as RehearsalStatus)}>
                  <option value="programado">Programado</option>
                  <option value="cancelado">Cancelado</option>
                </select>
              </label>
            ) : null}
            <label className="full-width">
              Descripción
              <textarea rows={3} maxLength={1000} value={description} onChange={(event) => setDescription(event.target.value)} />
            </label>
          </div>
          <div className="button-row">
            <button type="submit" className="button primary" disabled={isSaving}>
              {isSaving ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Crear ensayo'}
            </button>
            {editingId ? <button type="button" className="button secondary" onClick={resetForm}>Dejar de editar</button> : null}
          </div>
        </form>
      ) : null}

      <div className="rehearsal-list">
        <div className="rehearsal-toolbar">
          <label>
            Mostrar
            <select value={filter} onChange={(event) => setFilter(event.target.value as RehearsalFilter)}>
              {filters.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          <button type="button" className="button secondary" onClick={() => void loadRehearsals()}>Actualizar</button>
        </div>
        {error ? <p className="error-text" role="alert">{error}</p> : null}
        {message ? <p className="success-message" role="status">{message}</p> : null}
        {isLoading ? <p role="status">Cargando ensayos…</p> : null}
        {!isLoading && visibleRehearsals.length === 0 ? (
          <p className="empty-state">No hay ensayos en esta categoría.</p>
        ) : null}
        {visibleRehearsals.map((rehearsal) => (
          <article className={`rehearsal-card${rehearsal.estado === 'cancelado' ? ' is-cancelled' : ''}`} key={rehearsal.id}>
            <div>
              <h3>{rehearsal.titulo}</h3>
              <p><strong>{formatDate(rehearsal.starts_at)}</strong> · {rehearsal.lugar}</p>
              {rehearsal.descripcion ? <p>{rehearsal.descripcion}</p> : null}
              {rehearsal.estado === 'cancelado' ? <span className="status-pill">Cancelado</span> : null}
            </div>
            {canManage ? (
              <div className="button-row">
                <button type="button" className="button secondary" onClick={() => editRehearsal(rehearsal)}>Editar</button>
                {rehearsal.estado === 'programado' ? (
                  <button type="button" className="button danger" onClick={() => void cancelRehearsal(rehearsal)}>Cancelar</button>
                ) : null}
              </div>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}
