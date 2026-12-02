import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

type PushJob = {
  job_id: string;
  notification_id: string;
  recipient_id: string;
  tipo: string;
  titulo: string;
  mensaje: string;
  path: string;
  attempt_count: number;
};

type PushSubscriptionRow = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  enabled: boolean;
  created_at: string;
  updated_at: string;
};

type PushQueueRow = {
  id: string;
  notification_id: string;
  recipient_id: string;
  attempt_count: number;
  next_attempt_at: string;
  claimed_until: string | null;
  delivery_status: 'pending' | 'accepted' | 'skipped' | 'failed';
  completed_at: string | null;
  last_error: string | null;
  created_at: string;
};

type PushDatabase = {
  public: {
    Tables: {
      push_subscriptions: {
        Row: PushSubscriptionRow;
        Insert: Pick<PushSubscriptionRow, 'user_id' | 'endpoint' | 'p256dh' | 'auth'>
          & Partial<PushSubscriptionRow>;
        Update: Partial<PushSubscriptionRow>;
        Relationships: [];
      };
      notification_push_queue: {
        Row: PushQueueRow;
        Insert: Pick<PushQueueRow, 'notification_id' | 'recipient_id'>
          & Partial<PushQueueRow>;
        Update: Partial<PushQueueRow>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      claim_notification_push_jobs: {
        Args: { p_limit?: number };
        Returns: PushJob[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

type PushClient = SupabaseClient<PushDatabase>;

const jsonHeaders = { 'Content-Type': 'application/json' };

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  const dispatchToken = Deno.env.get('AMVS_PUSH_DISPATCH_TOKEN');
  if (!dispatchToken) {
    console.error('AMVS_PUSH_DISPATCH_TOKEN is not configured.');
    return Response.json({ error: 'Push dispatch is not configured.' }, { status: 500, headers: jsonHeaders });
  }
  if (request.headers.get('x-amvs-dispatch-secret') !== dispatchToken) {
    return Response.json({ error: 'Unauthorized.' }, { status: 401, headers: jsonHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const vapidPublicKey = Deno.env.get('AMVS_VAPID_PUBLIC_KEY');
  const vapidPrivateKey = Deno.env.get('AMVS_VAPID_PRIVATE_KEY');
  const vapidSubject = Deno.env.get('AMVS_VAPID_SUBJECT');

  if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey || !vapidSubject) {
    console.error('Push dispatch is missing required Supabase or VAPID configuration.');
    return Response.json({ error: 'Push dispatch is not configured.' }, { status: 500, headers: jsonHeaders });
  }

  const supabase = createClient<PushDatabase>(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
    const { data: jobs, error: claimError } = await supabase.rpc('claim_notification_push_jobs', {
      p_limit: 25,
    });
    if (claimError) throw claimError;

    let processed = 0;
    for (const job of jobs ?? []) {
      await processJob(supabase, job);
      processed += 1;
    }

    return Response.json({ processed }, { headers: jsonHeaders });
  } catch (error) {
    console.error('Push dispatch failed:', error);
    return Response.json({ error: 'Push dispatch failed.' }, { status: 500, headers: jsonHeaders });
  }
});

async function processJob(supabase: PushClient, job: PushJob): Promise<void> {
  const { data: subscriptions, error: subscriptionError } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('user_id', job.recipient_id)
    .eq('enabled', true);

  if (subscriptionError) {
    await recordFailure(supabase, job, 'No se pudieron consultar las suscripciones.');
    return;
  }

  if ((subscriptions ?? []).length === 0) {
    const { error } = await supabase
      .from('notification_push_queue')
      .update({
        delivery_status: 'skipped',
        completed_at: new Date().toISOString(),
        claimed_until: null,
        last_error: null,
      })
      .eq('id', job.job_id);
    if (error) throw error;
    return;
  }

  const isPrivateNotice = job.tipo === 'private';
  const payload = JSON.stringify({
    id: job.notification_id,
    title: isPrivateNotice ? 'Nuevo aviso privado de AM VS' : job.titulo,
    body: isPrivateNotice ? 'Abre AM VS para consultar el contenido.' : job.mensaje,
    path: job.path,
    type: job.tipo,
  });

  const failures: string[] = [];
  await Promise.all((subscriptions ?? []).map(async (subscription) => {
    try {
      await webpush.sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        payload,
        { TTL: 3600, urgency: 'normal' },
      );
    } catch (error) {
      const statusCode = getPushStatus(error);
      if (statusCode === 404 || statusCode === 410) {
        const { error: deleteError } = await supabase
          .from('push_subscriptions')
          .delete()
          .eq('id', subscription.id);
        if (deleteError) failures.push('No se pudo limpiar una suscripción caducada.');
        return;
      }

      failures.push(statusCode ? `El proveedor push respondió ${statusCode}.` : 'Falló un envío push.');
    }
  }));

  if (failures.length > 0) {
    await recordFailure(supabase, job, failures[0]);
    return;
  }

  const { error: updateError } = await supabase
    .from('notification_push_queue')
    .update({
      delivery_status: 'accepted',
      completed_at: new Date().toISOString(),
      claimed_until: null,
      last_error: null,
    })
    .eq('id', job.job_id);
  if (updateError) throw updateError;
}

async function recordFailure(
  supabase: PushClient,
  job: PushJob,
  message: string,
): Promise<void> {
  const { error } = await supabase
    .from('notification_push_queue')
    .update({
      delivery_status: job.attempt_count >= 5 ? 'failed' : 'pending',
      claimed_until: null,
      last_error: message,
    })
    .eq('id', job.job_id);
  if (error) throw error;
}

function getPushStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object' || !('statusCode' in error)) return undefined;
  return typeof error.statusCode === 'number' ? error.statusCode : undefined;
}
