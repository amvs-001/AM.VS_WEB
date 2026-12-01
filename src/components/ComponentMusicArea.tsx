import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import MediaEmbed from './MediaEmbed';
import type { RepertoireItem } from '../types';

type AssignmentRow = {
  id: string;
  voice_id: string;
  profile_id: string;
  orden: number;
};

type VoiceRow = {
  id: string;
  repertoire_id: string;
  nombre: string;
  instrumento: string;
};

type ResourceRow = {
  id: string;
  repertoire_id: string;
  voice_id: string | null;
  titulo: string;
  tipo: 'partitura' | 'audio' | 'video' | 'documento' | 'enlace';
  instrumento: string | null;
  storage_path: string | null;
  external_url: string | null;
  version: number;
  created_at: string;
  signed_url?: string;
};

type AssignedVoice = {
  assignment: AssignmentRow;
  voice: VoiceRow;
  march: RepertoireItem;
};

export default function ComponentMusicArea({
  userId,
  repertoire,
}: {
  userId: string;
  repertoire: RepertoireItem[];
}) {
  const [assignedVoices, setAssignedVoices] = useState<AssignedVoice[]>([]);
  const [resources, setResources] = useState<ResourceRow[]>([]);
  const [search, setSearch] = useState('');
  const [instrumentFilter, setInstrumentFilter] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    let isMounted = true;
    const client = supabase;
    const load = async () => {
      setIsLoading(true);
      setError('');
      const { data: assignmentData, error: assignmentError } = await client
        .from('music_assignments')
        .select('id, voice_id, profile_id, orden')
        .eq('profile_id', userId)
        .order('orden', { ascending: true });

      if (!isMounted) return;
      if (assignmentError) {
        setError(`No se pudieron cargar tus asignaciones: ${assignmentError.message}`);
        setAssignedVoices([]);
        setResources([]);
        setIsLoading(false);
        return;
      }

      const assignments = (assignmentData ?? []) as AssignmentRow[];
      if (!assignments.length) {
        setAssignedVoices([]);
        setResources([]);
        setIsLoading(false);
        return;
      }

      const voiceIds = [...new Set(assignments.map((assignment) => assignment.voice_id))];
      const { data: voiceData, error: voiceError } = await client
        .from('music_voices')
        .select('id, repertoire_id, nombre, instrumento')
        .in('id', voiceIds);

      if (!isMounted) return;
      if (voiceError) {
        setError(`No se pudieron cargar tus voces: ${voiceError.message}`);
        setIsLoading(false);
        return;
      }

      const voices = (voiceData ?? []) as VoiceRow[];
      const voiceById = new Map(voices.map((voice) => [voice.id, voice]));
      const marchById = new Map(repertoire.map((march) => [march.id, march]));
      const nextAssignedVoices = assignments.flatMap((assignment) => {
        const voice = voiceById.get(assignment.voice_id);
        const march = voice ? marchById.get(voice.repertoire_id) : undefined;
        return voice && march ? [{ assignment, voice, march }] : [];
      });
      setAssignedVoices(nextAssignedVoices);

      const marchIds = [...new Set(nextAssignedVoices.map((item) => item.march.id))];
      if (!marchIds.length) {
        setResources([]);
        setIsLoading(false);
        return;
      }

      const { data: resourceData, error: resourceError } = await client
        .from('music_resources')
        .select('id, repertoire_id, voice_id, titulo, tipo, instrumento, storage_path, external_url, version, created_at')
        .in('repertoire_id', marchIds)
        .eq('is_current', true)
        .order('titulo', { ascending: true });

      if (!isMounted) return;
      if (resourceError) {
        setError(`No se pudieron cargar los recursos autorizados: ${resourceError.message}`);
        setResources([]);
        setIsLoading(false);
        return;
      }

      const resourceRows = (resourceData ?? []) as ResourceRow[];
      const signedResults = await Promise.all(resourceRows.map(async (resource) => {
        if (!resource.storage_path) return { resource, signedUrl: resource.external_url ?? '', error: null };
        const { data, error: signedUrlError } = await client.storage
          .from('music-library')
          .createSignedUrl(resource.storage_path, 3600);
        return {
          resource,
          signedUrl: data?.signedUrl ?? '',
          error: signedUrlError?.message ?? null,
        };
      }));

      if (!isMounted) return;
      const failedResource = signedResults.find((result) => result.error);
      if (failedResource?.error) {
        setError(`No se pudo generar un enlace seguro para un recurso: ${failedResource.error}`);
      }
      setResources(signedResults.flatMap(({ resource, signedUrl }) =>
        signedUrl ? [{ ...resource, signed_url: signedUrl }] : [],
      ));
      setIsLoading(false);
    };

    void load();
    return () => { isMounted = false; };
  }, [userId, repertoire]);

  const instruments = useMemo(
    () => [...new Set(assignedVoices.map(({ voice }) => voice.instrumento))].sort((a, b) => a.localeCompare(b)),
    [assignedVoices],
  );
  const filteredVoices = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return assignedVoices.filter(({ march, voice }) =>
      (!query || `${march.title} ${voice.nombre} ${voice.instrumento}`.toLocaleLowerCase().includes(query))
      && (!instrumentFilter || voice.instrumento === instrumentFilter),
    );
  }, [assignedVoices, instrumentFilter, search]);
  const marchGroups = useMemo(() => {
    const groups = new Map<string, AssignedVoice[]>();
    filteredVoices.forEach((item) => {
      const group = groups.get(item.march.id) ?? [];
      group.push(item);
      groups.set(item.march.id, group);
    });
    return [...groups.values()];
  }, [filteredVoices]);

  return (
    <section className="admin-section component-music-area">
      <h2>Mis marchas y recursos</h2>
      <div className="field-grid">
        <label>
          Buscar marcha o voz
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Escribe para buscar" />
        </label>
        <label>
          Filtrar por instrumento
          <select value={instrumentFilter} onChange={(event) => setInstrumentFilter(event.target.value)}>
            <option value="">Todos los instrumentos</option>
            {instruments.map((instrument) => <option key={instrument} value={instrument}>{instrument}</option>)}
          </select>
        </label>
      </div>
      {error ? <p className="error-text" role="alert">{error}</p> : null}
      {isLoading ? <p role="status">Cargando tus asignaciones y recursos…</p> : null}
      {!isLoading && !assignedVoices.length ? (
        <p className="empty-state">Todavía no tienes asignaciones musicales. La directiva las verá en esta zona cuando las añada.</p>
      ) : null}
      {!isLoading && assignedVoices.length > 0 && !marchGroups.length ? (
        <p className="empty-state">No hay asignaciones que coincidan con esos filtros.</p>
      ) : null}

      <div className="component-march-list">
        {marchGroups.map((group) => {
          const march = group[0].march;
          return (
            <article className="admin-music-card" key={march.id}>
              <h3>{march.title}</h3>
              <p>{[march.category, march.author].filter(Boolean).join(' · ')}</p>
              <div className="component-voice-list">
                {group.map(({ assignment, voice }, index) => {
                  const position = index === 0 ? 'Titular' : `Suplente ${index}`;
                  const voiceResources = resources.filter((resource) =>
                    resource.repertoire_id === march.id
                    && (resource.voice_id === null || resource.voice_id === voice.id),
                  );
                  return (
                    <section className="component-voice-card" key={assignment.id}>
                      <h4>{voice.instrumento} · {voice.nombre}</h4>
                      <p><strong>Tu posición:</strong> {position}</p>
                      {voiceResources.length ? (
                        <ul className="music-resource-list">
                          {voiceResources.map((resource) => (
                            <li key={resource.id}>
                              <span>{resource.titulo} · {resource.tipo}{resource.instrumento ? ` · ${resource.instrumento}` : ''}</span>
                              {(resource.tipo === 'audio' || resource.tipo === 'video') && resource.signed_url ? (
                                <MediaEmbed url={resource.signed_url} title={resource.titulo} />
                              ) : resource.signed_url ? (
                                <a href={resource.signed_url} target="_blank" rel="noreferrer">Ver o descargar v{resource.version}</a>
                              ) : null}
                              <small>Actualizado: {new Date(resource.created_at).toLocaleDateString()}</small>
                            </li>
                          ))}
                        </ul>
                      ) : <p>No hay recursos autorizados para esta voz.</p>}
                    </section>
                  );
                })}
              </div>
              {march.videoUrl || march.audioUrl ? (
                <section className="component-public-media">
                  <h4>Multimedia pública de la ficha</h4>
                  {march.videoUrl ? <MediaEmbed url={march.videoUrl} title={`Vídeo de ${march.title}`} /> : null}
                  {march.audioUrl ? <MediaEmbed url={march.audioUrl} title={`Audio de ${march.title}`} /> : null}
                </section>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
