import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { RepertoireItem } from '../types';

type Voice = {
  id: string;
  repertoire_id: string;
  nombre: string;
  instrumento: string;
  orden: number;
};

type Assignment = {
  id: string;
  voice_id: string;
  profile_id: string;
  orden: number;
};

type ComponentProfile = {
  id: string;
  nombre: string;
  apellidos: string;
  apodo: string;
  rol: string;
  es_componente: boolean;
};

type MusicResource = {
  id: string;
  resource_group_id: string;
  repertoire_id: string;
  voice_id: string | null;
  titulo: string;
  tipo: 'partitura' | 'audio' | 'video' | 'documento' | 'enlace';
  instrumento: string | null;
  storage_path: string | null;
  external_url: string | null;
  version: number;
  is_current: boolean;
  created_at: string;
};

const resourceTypes: Array<{ value: MusicResource['tipo']; label: string }> = [
  { value: 'partitura', label: 'Partitura PDF' },
  { value: 'audio', label: 'Audio' },
  { value: 'video', label: 'Vídeo externo' },
  { value: 'documento', label: 'Documento' },
  { value: 'enlace', label: 'Enlace externo' },
];

function componentName(profile: ComponentProfile): string {
  return [profile.nombre, profile.apellidos].filter(Boolean).join(' ') || profile.apodo || 'Componente';
}

function fileContentType(file: File): string | null {
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension === 'pdf') return 'application/pdf';
  if (extension === 'mp3') return 'audio/mpeg';
  if (extension === 'm4a') return 'audio/mp4';
  if (extension === 'wav') return 'audio/wav';
  if (extension === 'ogg') return 'audio/ogg';
  return null;
}

export default function AdminMusicManager({ repertoire }: { repertoire: RepertoireItem[] }) {
  const [selectedMarchId, setSelectedMarchId] = useState('');
  const [marchSearch, setMarchSearch] = useState('');
  const [voices, setVoices] = useState<Voice[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [profiles, setProfiles] = useState<ComponentProfile[]>([]);
  const [resources, setResources] = useState<MusicResource[]>([]);
  const [voiceForm, setVoiceForm] = useState({ nombre: '', instrumento: '', orden: '0' });
  const [selectedProfiles, setSelectedProfiles] = useState<Record<string, string>>({});
  const [resourceForm, setResourceForm] = useState({
    voiceId: '',
    title: '',
    type: 'partitura' as MusicResource['tipo'],
    instrument: '',
    externalUrl: '',
  });
  const [resourceFile, setResourceFile] = useState<File | null>(null);
  const [replacementGroupId, setReplacementGroupId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (repertoire.length && !repertoire.some((march) => march.id === selectedMarchId)) {
      setSelectedMarchId(repertoire[0].id);
    }
  }, [selectedMarchId, repertoire]);

  useEffect(() => {
    if (!supabase) return;
    let isMounted = true;
    supabase
      .from('profiles')
      .select('id, nombre, apellidos, apodo, rol, es_componente')
      .eq('activo', true)
      .order('nombre', { ascending: true })
      .then(({ data, error: profilesError }) => {
        if (!isMounted) return;
        if (profilesError) setError(`No se pudieron cargar los componentes: ${profilesError.message}`);
        else {
          setProfiles(((data ?? []) as ComponentProfile[])
            .filter((profile) => profile.rol === 'Componente' || profile.es_componente));
        }
      });
    return () => { isMounted = false; };
  }, []);

  const loadMarch = useCallback(async () => {
    if (!supabase || !selectedMarchId) return;
    setIsLoading(true);
    setError('');
    const [voicesResponse, resourcesResponse] = await Promise.all([
      supabase
        .from('music_voices')
        .select('id, repertoire_id, nombre, instrumento, orden')
        .eq('repertoire_id', selectedMarchId)
        .order('orden', { ascending: true })
        .order('nombre', { ascending: true }),
      supabase
        .from('music_resources')
        .select('id, resource_group_id, repertoire_id, voice_id, titulo, tipo, instrumento, storage_path, external_url, version, is_current, created_at')
        .eq('repertoire_id', selectedMarchId)
        .order('created_at', { ascending: false }),
    ]);

    if (voicesResponse.error || resourcesResponse.error) {
      setError((voicesResponse.error ?? resourcesResponse.error)?.message ?? 'No se pudieron cargar los datos musicales.');
      setVoices([]);
      setAssignments([]);
      setResources([]);
      setIsLoading(false);
      return;
    }

    const nextVoices = (voicesResponse.data ?? []) as Voice[];
    setVoices(nextVoices);
    setResources((resourcesResponse.data ?? []) as MusicResource[]);
    if (!nextVoices.length) {
      setAssignments([]);
      setIsLoading(false);
      return;
    }

    const { data: assignmentData, error: assignmentsError } = await supabase
      .from('music_assignments')
      .select('id, voice_id, profile_id, orden')
      .in('voice_id', nextVoices.map((voice) => voice.id))
      .order('orden', { ascending: true });

    if (assignmentsError) setError(assignmentsError.message);
    else setAssignments((assignmentData ?? []) as Assignment[]);
    setIsLoading(false);
  }, [selectedMarchId]);

  useEffect(() => {
    void loadMarch();
  }, [loadMarch]);

  const filteredRepertoire = useMemo(() => {
    const query = marchSearch.trim().toLocaleLowerCase();
    return query
      ? repertoire.filter((march) => march.title.toLocaleLowerCase().includes(query))
      : repertoire;
  }, [marchSearch, repertoire]);
  const selectedMarch = repertoire.find((march) => march.id === selectedMarchId);
  const components = profiles;
  const profileById = new Map(profiles.map((profile) => [profile.id, profile]));
  const voiceById = new Map(voices.map((voice) => [voice.id, voice]));
  const sortedResources = [...resources].sort((a, b) =>
    a.resource_group_id.localeCompare(b.resource_group_id) || b.version - a.version,
  );

  const addVoice = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !selectedMarchId) return;
    const nombre = voiceForm.nombre.trim();
    const instrumento = voiceForm.instrumento.trim();
    if (!nombre || !instrumento) {
      setError('Indica el nombre de la voz y el instrumento.');
      return;
    }
    setIsSaving(true);
    setError('');
    setMessage('');
    const { error: saveError } = await supabase.from('music_voices').insert({
      repertoire_id: selectedMarchId,
      nombre,
      instrumento,
      orden: Number(voiceForm.orden) || voices.length,
    });
    if (saveError) setError(saveError.message);
    else {
      setVoiceForm({ nombre: '', instrumento: '', orden: String(voices.length + 1) });
      setMessage('Voz añadida a esta marcha.');
      await loadMarch();
    }
    setIsSaving(false);
  };

  const updateVoice = async (event: FormEvent<HTMLFormElement>, voiceId: string) => {
    event.preventDefault();
    if (!supabase) return;
    const form = new FormData(event.currentTarget);
    const nombre = String(form.get('nombre') ?? '').trim();
    const instrumento = String(form.get('instrumento') ?? '').trim();
    const orden = Number(form.get('orden'));
    if (!nombre || !instrumento || !Number.isInteger(orden)) {
      setError('Completa el nombre, instrumento y orden de la voz.');
      return;
    }
    setIsSaving(true);
    setError('');
    const { error: saveError } = await supabase
      .from('music_voices')
      .update({ nombre, instrumento, orden, updated_at: new Date().toISOString() })
      .eq('id', voiceId);
    if (saveError) setError(saveError.message);
    else {
      setMessage('Voz actualizada.');
      await loadMarch();
    }
    setIsSaving(false);
  };

  const deleteVoice = async (voice: Voice) => {
    if (!supabase || !window.confirm(`¿Eliminar la voz «${voice.nombre}»? Se eliminarán sus asignaciones; primero elimina o reasigna sus recursos.`)) return;
    setError('');
    const { error: deleteError } = await supabase.from('music_voices').delete().eq('id', voice.id);
    if (deleteError) setError(deleteError.message);
    else {
      setMessage('Voz eliminada.');
      await loadMarch();
    }
  };

  const assignComponent = async (voiceId: string) => {
    if (!supabase) return;
    const profileId = selectedProfiles[voiceId];
    if (!profileId) {
      setError('Selecciona un componente para asignarlo.');
      return;
    }
    setIsSaving(true);
    setError('');
    const { error: assignError } = await supabase.rpc('assign_component_to_voice', {
      p_voice_id: voiceId,
      p_profile_id: profileId,
    });
    if (assignError) setError(assignError.message);
    else {
      setSelectedProfiles((current) => ({ ...current, [voiceId]: '' }));
      setMessage('Componente asignado.');
      await loadMarch();
    }
    setIsSaving(false);
  };

  const reorderAssignments = async (voiceId: string, assignmentId: string, direction: -1 | 1) => {
    if (!supabase) return;
    const ordered = assignments.filter((assignment) => assignment.voice_id === voiceId);
    const currentIndex = ordered.findIndex((assignment) => assignment.id === assignmentId);
    const nextIndex = currentIndex + direction;
    if (currentIndex < 0 || nextIndex < 0 || nextIndex >= ordered.length) return;
    [ordered[currentIndex], ordered[nextIndex]] = [ordered[nextIndex], ordered[currentIndex]];
    setIsSaving(true);
    setError('');
    const { error: reorderError } = await supabase.rpc('reorder_music_assignments', {
      p_voice_id: voiceId,
      p_assignment_ids: ordered.map((assignment) => assignment.id),
    });
    if (reorderError) setError(reorderError.message);
    else {
      setMessage('Orden de titulares y suplentes actualizado.');
      await loadMarch();
    }
    setIsSaving(false);
  };

  const removeAssignment = async (assignment: Assignment) => {
    if (!supabase || !window.confirm('¿Quitar este componente de la voz?')) return;
    setError('');
    const { error: deleteError } = await supabase.from('music_assignments').delete().eq('id', assignment.id);
    if (deleteError) setError(deleteError.message);
    else {
      setMessage('Asignación eliminada.');
      await loadMarch();
    }
  };

  const resetResourceForm = () => {
    setReplacementGroupId('');
    setResourceForm({ voiceId: '', title: '', type: 'partitura', instrument: '', externalUrl: '' });
    setResourceFile(null);
  };

  const startNewVersion = (resource: MusicResource) => {
    setReplacementGroupId(resource.resource_group_id);
    setResourceForm({
      voiceId: resource.voice_id ?? '',
      title: resource.titulo,
      type: resource.tipo,
      instrument: resource.instrumento ?? '',
      externalUrl: '',
    });
    setResourceFile(null);
    setMessage(`Preparando la siguiente versión de «${resource.titulo}».`);
    document.getElementById('music-resource-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const publishResource = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !selectedMarchId) return;
    const title = resourceForm.title.trim();
    const externalUrl = resourceForm.externalUrl.trim();
    if (!title) {
      setError('Indica el nombre del recurso.');
      return;
    }
    if (!resourceFile && !externalUrl) {
      setError('Selecciona un archivo o introduce un enlace HTTPS.');
      return;
    }
    if (externalUrl && !/^https:\/\//i.test(externalUrl)) {
      setError('Los enlaces deben comenzar por https://.');
      return;
    }
    if (resourceFile) {
      const contentType = fileContentType(resourceFile);
      if (!contentType) {
        setError('Solo se permiten PDF, MP3, M4A, WAV y OGG. Para vídeos, utiliza un enlace externo.');
        return;
      }
      if (resourceFile.size > 25 * 1024 * 1024) {
        setError('El archivo supera el límite de 25 MB.');
        return;
      }
      if (resourceForm.type === 'video' || resourceForm.type === 'enlace') {
        setError('Los vídeos y enlaces deben añadirse mediante una URL HTTPS, no como archivo subido.');
        return;
      }
      if (resourceForm.type === 'partitura' && contentType !== 'application/pdf') {
        setError('Las partituras deben ser archivos PDF.');
        return;
      }
      if (resourceForm.type === 'audio' && !contentType.startsWith('audio/')) {
        setError('Para recursos de audio, selecciona un archivo de audio compatible.');
        return;
      }
      if (resourceForm.type === 'documento' && contentType !== 'application/pdf') {
        setError('Los documentos deben subirse en formato PDF.');
        return;
      }
    }
    if (resourceFile && externalUrl) {
      setError('Elige un archivo o un enlace, no ambos.');
      return;
    }

    setIsSaving(true);
    setError('');
    setMessage('');
    const groupId = replacementGroupId || crypto.randomUUID();
    let storagePath: string | null = null;
    let uploadErrorMessage = '';

    if (resourceFile) {
      const contentType = fileContentType(resourceFile);
      const extension = resourceFile.name.split('.').pop()?.toLowerCase() ?? 'bin';
      storagePath = `${selectedMarchId}/${resourceForm.voiceId || 'general'}/${groupId}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from('music-library')
        .upload(storagePath, resourceFile, { contentType: contentType ?? undefined, upsert: false });
      if (uploadError) {
        setError(`No se pudo subir el archivo: ${uploadError.message}`);
        setIsSaving(false);
        return;
      }
    }

    const { error: publishError } = await supabase.rpc('publish_music_resource', {
      p_resource_group_id: groupId,
      p_repertoire_id: selectedMarchId,
      p_voice_id: resourceForm.voiceId || null,
      p_titulo: title,
      p_tipo: resourceForm.type,
      p_instrumento: resourceForm.instrument.trim() || null,
      p_storage_path: storagePath,
      p_external_url: externalUrl || null,
    });

    if (publishError) {
      uploadErrorMessage = publishError.message;
      if (storagePath) {
        const { error: cleanupError } = await supabase.storage.from('music-library').remove([storagePath]);
        if (cleanupError) {
          uploadErrorMessage += ` Además, no se pudo limpiar el archivo subido: ${cleanupError.message}`;
        }
      }
      setError(`No se pudo publicar el recurso: ${uploadErrorMessage}`);
    } else {
      setMessage(replacementGroupId ? 'Nueva versión guardada; la anterior se conserva en el historial.' : 'Recurso añadido.');
      resetResourceForm();
      await loadMarch();
    }
    setIsSaving(false);
  };

  const deleteResource = async (resource: MusicResource) => {
    if (!supabase || !window.confirm(`¿Eliminar «${resource.titulo}» v${resource.version}?`)) return;
    setError('');
    const { error: deleteError } = await supabase.from('music_resources').delete().eq('id', resource.id);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    if (resource.storage_path) {
      const { error: storageError } = await supabase.storage.from('music-library').remove([resource.storage_path]);
      if (storageError) {
        await loadMarch();
        setError(`El registro se eliminó, pero el archivo quedó en el almacenamiento: ${storageError.message}`);
        return;
      }
    }
    setMessage('Recurso eliminado.');
    await loadMarch();
  };

  const openResource = async (resource: MusicResource) => {
    if (!supabase) return;
    if (resource.external_url) {
      window.open(resource.external_url, '_blank', 'noopener,noreferrer');
      return;
    }
    if (!resource.storage_path) return;
    const popup = window.open('about:blank', '_blank');
    if (!popup) {
      setError('Permite ventanas emergentes para abrir este archivo.');
      return;
    }
    const { data, error: signedUrlError } = await supabase.storage
      .from('music-library')
      .createSignedUrl(resource.storage_path, 600);
    if (signedUrlError) {
      popup.close();
      setError(`No se pudo abrir el archivo: ${signedUrlError.message}`);
    } else {
      popup.location.href = data.signedUrl;
    }
  };

  return (
    <section id="admin-music" className="admin-section">
      <div className="admin-section-header">
        <h2>Gestión musical</h2>
        <p>Selecciona una marcha para administrar sus voces, asignaciones y recursos.</p>
      </div>
      {error ? <p className="error-text" role="alert">{error}</p> : null}
      {message ? <p className="success-message" role="status">{message}</p> : null}

      <div className="field-grid">
        <label>
          Buscar marcha
          <input value={marchSearch} onChange={(event) => setMarchSearch(event.target.value)} placeholder="Nombre de la marcha" />
        </label>
        <label>
          Marcha seleccionada
          <select value={selectedMarchId} onChange={(event) => setSelectedMarchId(event.target.value)}>
            {filteredRepertoire.map((march) => <option key={march.id} value={march.id}>{march.title}</option>)}
          </select>
        </label>
      </div>

      {!repertoire.length ? <p className="empty-state">No hay marchas disponibles en el repertorio.</p> : null}
      {selectedMarch ? (
        <>
          <div className="admin-music-section">
            <h3>{selectedMarch.title} · Voces</h3>
            <form className="field-grid" onSubmit={(event) => void addVoice(event)}>
              <label>
                Voz
                <input required value={voiceForm.nombre} onChange={(event) => setVoiceForm((current) => ({ ...current, nombre: event.target.value }))} placeholder="Roncos, Rufe..." />
              </label>
              <label>
                Instrumento
                <input required value={voiceForm.instrumento} onChange={(event) => setVoiceForm((current) => ({ ...current, instrumento: event.target.value }))} placeholder="Percusión, trompeta..." />
              </label>
              <label>
                Orden
                <input type="number" value={voiceForm.orden} onChange={(event) => setVoiceForm((current) => ({ ...current, orden: event.target.value }))} />
              </label>
              <button className="button primary" type="submit" disabled={isSaving}>{isSaving ? 'Guardando…' : 'Añadir voz'}</button>
            </form>

            {isLoading ? <p role="status">Cargando voces y recursos…</p> : voices.map((voice) => {
              const voiceAssignments = assignments
                .filter((assignment) => assignment.voice_id === voice.id)
                .sort((a, b) => a.orden - b.orden);
              return (
                <article className="admin-music-card" key={voice.id}>
                  <form className="field-grid" onSubmit={(event) => void updateVoice(event, voice.id)}>
                    <label>
                      Voz
                      <input name="nombre" required defaultValue={voice.nombre} />
                    </label>
                    <label>
                      Instrumento
                      <input name="instrumento" required defaultValue={voice.instrumento} />
                    </label>
                    <label>
                      Orden
                      <input name="orden" type="number" required defaultValue={voice.orden} />
                    </label>
                    <div className="admin-inline-actions">
                      <button className="button secondary" type="submit" disabled={isSaving}>Guardar voz</button>
                      <button className="button secondary" type="button" onClick={() => void deleteVoice(voice)}>Eliminar voz</button>
                    </div>
                  </form>

                  <h4>Titular y suplentes</h4>
                  {voiceAssignments.length ? (
                    <ol className="music-assignment-list">
                      {voiceAssignments.map((assignment, index) => {
                        const profile = profileById.get(assignment.profile_id);
                        return (
                          <li key={assignment.id}>
                            <strong>{index === 0 ? 'Titular' : `Suplente ${index}`}</strong>
                            <span>{profile ? componentName(profile) : 'Cuenta no disponible'}</span>
                            <div className="admin-inline-actions">
                              <button type="button" className="button secondary" disabled={isSaving || index === 0} onClick={() => void reorderAssignments(voice.id, assignment.id, -1)} aria-label="Subir asignación">↑</button>
                              <button type="button" className="button secondary" disabled={isSaving || index === voiceAssignments.length - 1} onClick={() => void reorderAssignments(voice.id, assignment.id, 1)} aria-label="Bajar asignación">↓</button>
                              <button type="button" className="button secondary" onClick={() => void removeAssignment(assignment)}>Quitar</button>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  ) : <p>Aún no hay componentes asignados a esta voz.</p>}

                  <div className="admin-inline-actions">
                    <label>
                      Añadir componente
                      <select value={selectedProfiles[voice.id] ?? ''} onChange={(event) => setSelectedProfiles((current) => ({ ...current, [voice.id]: event.target.value }))}>
                        <option value="">Selecciona un componente</option>
                        {components.map((profile) => (
                          voiceAssignments.some((assignment) => assignment.profile_id === profile.id) ? null : (
                          <option key={profile.id} value={profile.id}>
                            {componentName(profile)}
                          </option>
                          )
                        ))}
                      </select>
                    </label>
                    <button className="button secondary" type="button" disabled={isSaving} onClick={() => void assignComponent(voice.id)}>Asignar</button>
                  </div>
                </article>
              );
            })}
            {!isLoading && !voices.length ? <p className="empty-state">Esta marcha todavía no tiene voces.</p> : null}
          </div>

          <div className="admin-music-section">
            <h3>Biblioteca de recursos · {selectedMarch.title}</h3>
            <form id="music-resource-form" className="field-grid" onSubmit={(event) => void publishResource(event)}>
              <label>
                Título
                <input required value={resourceForm.title} onChange={(event) => setResourceForm((current) => ({ ...current, title: event.target.value }))} />
              </label>
              <label>
                Tipo
                <select value={resourceForm.type} onChange={(event) => setResourceForm((current) => ({ ...current, type: event.target.value as MusicResource['tipo'] }))}>
                  {resourceTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                </select>
              </label>
              <label>
                Voz (opcional)
                <select value={resourceForm.voiceId} onChange={(event) => setResourceForm((current) => ({ ...current, voiceId: event.target.value }))}>
                  <option value="">Toda la marcha</option>
                  {voices.map((voice) => <option key={voice.id} value={voice.id}>{voice.instrumento} · {voice.nombre}</option>)}
                </select>
              </label>
              <label>
                Instrumento (opcional)
                <input value={resourceForm.instrument} onChange={(event) => setResourceForm((current) => ({ ...current, instrument: event.target.value }))} />
              </label>
              <label className="full-width">
                Archivo (PDF, MP3, M4A, WAV u OGG; máximo 25 MB)
                <input
                  type="file"
                  accept=".pdf,.mp3,.m4a,.wav,.ogg,application/pdf,audio/mpeg,audio/mp4,audio/wav,audio/ogg"
                  onChange={(event) => setResourceFile(event.target.files?.[0] ?? null)}
                />
              </label>
              <label className="full-width">
                O enlace HTTPS (YouTube para vídeos, por ejemplo)
                <input type="url" value={resourceForm.externalUrl} onChange={(event) => setResourceForm((current) => ({ ...current, externalUrl: event.target.value }))} placeholder="https://" />
              </label>
              {replacementGroupId ? <p className="helper-text full-width">Se guardará como una nueva versión; la anterior se mantendrá en el historial.</p> : null}
              <div className="admin-inline-actions full-width">
                <button className="button primary" type="submit" disabled={isSaving}>{isSaving ? 'Guardando…' : replacementGroupId ? 'Publicar nueva versión' : 'Añadir recurso'}</button>
                {replacementGroupId ? <button className="button secondary" type="button" onClick={resetResourceForm}>Cancelar versión</button> : null}
              </div>
            </form>

            {selectedMarch.videoUrl || selectedMarch.audioUrl ? (
              <p className="helper-text">La ficha pública de esta marcha ya tiene
                {selectedMarch.videoUrl ? ' un vídeo' : ''}
                {selectedMarch.videoUrl && selectedMarch.audioUrl ? ' y' : ''}
                {selectedMarch.audioUrl ? ' un audio' : ''}. Se conservan en su ficha original y no se duplican aquí.
              </p>
            ) : null}

            {resources.length ? (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr><th>Recurso</th><th>Voz/instrumento</th><th>Versión</th><th>Acciones</th></tr>
                  </thead>
                  <tbody>
                    {sortedResources.map((resource) => (
                      <tr key={resource.id}>
                        <td>{resource.titulo}<small>{resourceTypes.find((type) => type.value === resource.tipo)?.label ?? resource.tipo}</small></td>
                        <td>{resource.voice_id ? voiceById.get(resource.voice_id)?.nombre ?? 'Voz eliminada' : 'Toda la marcha'}{resource.instrumento ? ` · ${resource.instrumento}` : ''}</td>
                        <td>v{resource.version} · {resource.is_current ? 'Actual' : 'Histórica'}<small>{new Date(resource.created_at).toLocaleDateString()}</small></td>
                        <td>
                          <div className="admin-inline-actions">
                            <button type="button" className="button secondary" onClick={() => void openResource(resource)}>Abrir</button>
                            {resource.is_current ? <button type="button" className="button secondary" onClick={() => startNewVersion(resource)}>Sustituir</button> : null}
                            <button type="button" className="button secondary" onClick={() => void deleteResource(resource)}>Eliminar</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p>Aún no hay recursos añadidos a esta marcha.</p>}
          </div>
        </>
      ) : null}
      {isSaving ? <p role="status">Guardando cambios…</p> : null}
    </section>
  );
}
