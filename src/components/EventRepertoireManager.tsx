import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';

type EventRepertoireRow = {
  event_id: string;
  repertoire_id: string;
  orden: number;
};

type RepertoireOption = {
  id: string;
  titulo: string;
  autor: string | null;
};

export default function EventRepertoireManager({
  eventId,
  eventTitle,
  onUpdated,
}: {
  eventId: string;
  eventTitle: string;
  onUpdated: () => void;
}) {
  const [assignments, setAssignments] = useState<EventRepertoireRow[]>([]);
  const [repertoire, setRepertoire] = useState<RepertoireOption[]>([]);
  const [selectedRepertoireId, setSelectedRepertoireId] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const availableRepertoire = useMemo(
    () => repertoire.filter((item) => !assignments.some((assignment) => assignment.repertoire_id === item.id)),
    [assignments, repertoire],
  );

  async function loadAssignments() {
    if (!supabase) {
      setError('Supabase no está configurado.');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError('');
    const [assignmentsResponse, repertoireResponse] = await Promise.all([
      supabase.from('event_repertoire').select('event_id, repertoire_id, orden').eq('event_id', eventId).order('orden'),
      supabase.from('repertoire').select('id, titulo, autor').order('titulo'),
    ]);

    if (assignmentsResponse.error || repertoireResponse.error) {
      const cause = assignmentsResponse.error ?? repertoireResponse.error;
      setError(
        assignmentsResponse.error?.code === '42P01' || assignmentsResponse.error?.code === 'PGRST205'
          ? 'Falta aplicar supabase/phase3_events_public_content.sql para gestionar repertorios por actuación.'
          : `No se pudo cargar el repertorio de la actuación: ${cause?.message ?? 'error desconocido'}`,
      );
      setAssignments([]);
      setRepertoire([]);
      setIsLoading(false);
      return;
    }

    setAssignments((assignmentsResponse.data ?? []) as EventRepertoireRow[]);
    setRepertoire((repertoireResponse.data ?? []) as RepertoireOption[]);
    setIsLoading(false);
  }

  useEffect(() => {
    void loadAssignments();
  }, [eventId]);

  async function addRepertoire() {
    if (!supabase || !selectedRepertoireId) return;
    setIsSaving(true);
    setError('');
    const { error: insertError } = await supabase.from('event_repertoire').insert({
      event_id: eventId,
      repertoire_id: selectedRepertoireId,
      orden: assignments.length,
    });
    if (insertError) {
      setError(`No se pudo añadir la marcha: ${insertError.message}`);
      setIsSaving(false);
      return;
    }
    setSelectedRepertoireId('');
    await loadAssignments();
    onUpdated();
    setIsSaving(false);
  }

  async function removeRepertoire(item: RepertoireOption) {
    if (!supabase) return;
    if (!window.confirm(`¿Quitar «${item.titulo}» de esta actuación? La ficha de la marcha no se eliminará.`)) return;

    setIsSaving(true);
    setError('');
    const { error: deleteError } = await supabase.from('event_repertoire')
      .delete()
      .eq('event_id', eventId)
      .eq('repertoire_id', item.id);
    if (deleteError) {
      setError(`No se pudo quitar la marcha de la actuación: ${deleteError.message}`);
      setIsSaving(false);
      return;
    }
    await loadAssignments();
    onUpdated();
    setIsSaving(false);
  }

  async function moveRepertoire(index: number, direction: -1 | 1) {
    if (!supabase) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= assignments.length) return;

    const reordered = [...assignments];
    [reordered[index], reordered[targetIndex]] = [reordered[targetIndex], reordered[index]];
    const orderedRows = reordered.map((row, order) => ({ ...row, orden: order }));
    setIsSaving(true);
    setError('');
    const { error: updateError } = await supabase.from('event_repertoire')
      .upsert(orderedRows, { onConflict: 'event_id,repertoire_id' });
    if (updateError) {
      setError(`No se pudo cambiar el orden de las marchas: ${updateError.message}`);
      await loadAssignments();
      setIsSaving(false);
      return;
    }
    setAssignments(orderedRows);
    onUpdated();
    setIsSaving(false);
  }

  const repertoireById = new Map(repertoire.map((item) => [item.id, item]));

  return (
    <section className="event-repertoire-manager" aria-label={`Repertorio de ${eventTitle}`}>
      <div>
        <h4>Repertorio de la actuación</h4>
        <p>Selecciona marchas existentes. Se guardan sólo sus referencias, no copias de las fichas ni de sus recursos.</p>
      </div>

      {error ? <p className="error-text" role="alert">{error}</p> : null}
      {isLoading ? <p role="status">Cargando repertorio…</p> : (
        <>
          <div className="field-grid">
            <label>
              Marcha del repertorio
              <select value={selectedRepertoireId} onChange={(event) => setSelectedRepertoireId(event.target.value)}>
                <option value="">Selecciona una marcha…</option>
                {availableRepertoire.map((item) => (
                  <option key={item.id} value={item.id}>{item.titulo}{item.autor ? ` · ${item.autor}` : ''}</option>
                ))}
              </select>
            </label>
            <div className="event-repertoire-add">
              <button type="button" className="button secondary" disabled={isSaving || !selectedRepertoireId} onClick={() => { void addRepertoire(); }}>
                Añadir marcha
              </button>
            </div>
          </div>

          {assignments.length === 0 ? <p className="helper-text">Todavía no hay marchas asignadas a esta actuación.</p> : (
            <ol className="event-repertoire-list">
              {assignments.map((assignment, index) => {
                const item = repertoireById.get(assignment.repertoire_id);
                if (!item) return null;
                return (
                  <li key={item.id}>
                    <span><strong>{index + 1}.</strong> {item.titulo}{item.autor ? ` · ${item.autor}` : ''}</span>
                    <div className="event-repertoire-actions">
                      <button type="button" className="button secondary" aria-label={`Subir ${item.titulo}`} disabled={isSaving || index === 0} onClick={() => { void moveRepertoire(index, -1); }}>↑</button>
                      <button type="button" className="button secondary" aria-label={`Bajar ${item.titulo}`} disabled={isSaving || index === assignments.length - 1} onClick={() => { void moveRepertoire(index, 1); }}>↓</button>
                      <button type="button" className="button secondary" disabled={isSaving} onClick={() => { void removeRepertoire(item); }}>Quitar</button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}
    </section>
  );
}
