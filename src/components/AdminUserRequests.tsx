import { FormEvent, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

type ComponentRequest = {
  id: string;
  user_id: string;
  estado: 'pendiente' | 'aprobada' | 'rechazada';
  motivo: string | null;
  created_at: string;
};

type ProfileRow = {
  id: string;
  nombre: string;
  apellidos: string;
  correo: string;
  rol: string;
  es_componente: boolean;
  activo: boolean;
};

export default function AdminUserRequests({ role }: { role: string }) {
  const [requests, setRequests] = useState<ComponentRequest[]>([]);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isResolving, setIsResolving] = useState(false);

  const loadData = async () => {
    if (!supabase) return;
    setIsLoading(true);
    setError('');

    const [requestsResponse, profilesResponse] = await Promise.all([
      supabase
        .from('component_requests')
        .select('id, user_id, estado, motivo, created_at')
        .order('created_at', { ascending: false }),
      supabase
        .from('profiles')
        .select('id, nombre, apellidos, correo, rol, es_componente, activo')
        .order('nombre', { ascending: true }),
    ]);

    if (requestsResponse.error || profilesResponse.error) {
      setError((requestsResponse.error ?? profilesResponse.error)?.message ?? 'No se pudieron cargar las solicitudes.');
    } else {
      setRequests((requestsResponse.data ?? []) as ComponentRequest[]);
      setProfiles((profilesResponse.data ?? []) as ProfileRow[]);
    }
    setIsLoading(false);
  };

  useEffect(() => {
    void loadData();
  }, []);

  const resolveRequest = async (requestId: string, estado: 'aprobada' | 'rechazada') => {
    if (!supabase) return;
    setIsResolving(true);
    setError('');
    const { error: resolveError } = await supabase.rpc('resolve_component_request', {
      request_id: requestId,
      nuevo_estado: estado,
    });
    if (resolveError) setError(resolveError.message);
    await loadData();
    setIsResolving(false);
  };

  const changeRole = async (event: FormEvent<HTMLFormElement>, profileId: string) => {
    event.preventDefault();
    if (!supabase) return;
    const form = new FormData(event.currentTarget);
    const nuevoRol = String(form.get('rol') ?? '');
    const activo = form.get('activo') === 'on';
    const esComponente = form.get('es_componente') === 'on';
    setError('');
    const { error: roleError } = await supabase.rpc('set_profile_role', {
      profile_id: profileId,
      nuevo_rol: nuevoRol,
      activo_nuevo: activo,
      es_componente_nuevo: esComponente,
    });
    if (roleError) setError(roleError.message);
    await loadData();
  };

  const profileById = new Map(profiles.map((profile) => [profile.id, profile]));

  return (
    <section id="admin-users" className="admin-section">
      <div className="admin-section-header">
        <h2>Usuarios y solicitudes de componentes</h2>
      </div>
      {error ? <p className="error-text" role="alert">{error}</p> : null}
      {isLoading ? <p role="status">Cargando usuarios…</p> : (
        <>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Solicitante</th>
                  <th>Motivo</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((request) => {
                  const profile = profileById.get(request.user_id);
                  return (
                    <tr key={request.id}>
                      <td>{profile ? `${profile.nombre} ${profile.apellidos}`.trim() : request.user_id}<small>{profile?.correo}</small></td>
                      <td>{request.motivo || 'Sin motivo'}</td>
                      <td>{request.estado}</td>
                      <td>
                        {request.estado === 'pendiente' ? (
                          <div className="admin-inline-actions">
                            <button type="button" className="button primary" disabled={isResolving} onClick={() => void resolveRequest(request.id, 'aprobada')}>Aprobar</button>
                            <button type="button" className="button secondary" disabled={isResolving} onClick={() => void resolveRequest(request.id, 'rechazada')}>Rechazar</button>
                          </div>
                        ) : 'Revisada'}
                      </td>
                    </tr>
                  );
                })}
                {requests.length === 0 ? <tr><td colSpan={4}>No hay solicitudes.</td></tr> : null}
              </tbody>
            </table>
          </div>

          {role === 'Superadministrador' ? (
            <div className="admin-table-wrap">
              <h3>Usuarios y roles</h3>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Usuario</th>
                    <th>Rol</th>
                    <th>Componente</th>
                    <th>Activo</th>
                    <th>Guardar</th>
                  </tr>
                </thead>
                <tbody>
                  {profiles.map((profile) => (
                    <tr key={profile.id}>
                      <td>{profile.nombre} {profile.apellidos}<small>{profile.correo}</small></td>
                      <td>
                        <form id={`role-${profile.id}`} onSubmit={(event) => void changeRole(event, profile.id)}>
                          <select name="rol" defaultValue={profile.rol} aria-label={`Rol de ${profile.nombre}`}>
                            <option>Visitante</option>
                            <option>Componente</option>
                            <option>Administrador</option>
                            <option>Superadministrador</option>
                          </select>
                        </form>
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          name="es_componente"
                          form={`role-${profile.id}`}
                          defaultChecked={profile.es_componente || profile.rol === 'Componente'}
                          aria-label={`También es Componente: ${profile.nombre}`}
                        />
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          name="activo"
                          form={`role-${profile.id}`}
                          defaultChecked={profile.activo}
                          aria-label={`Usuario activo: ${profile.nombre}`}
                        />
                      </td>
                      <td><button className="button secondary" type="submit" form={`role-${profile.id}`}>Guardar</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
