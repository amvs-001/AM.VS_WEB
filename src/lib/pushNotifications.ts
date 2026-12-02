import { supabase } from './supabase';

const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '';

export function isPushSupported(): boolean {
  return typeof window !== 'undefined'
    && 'Notification' in window
    && 'serviceWorker' in navigator
    && 'PushManager' in window;
}

function decodeApplicationServerKey(value: string): ArrayBuffer {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const decoded = Uint8Array.from(window.atob(padded), (character) => character.charCodeAt(0));
  const buffer = new ArrayBuffer(decoded.length);
  new Uint8Array(buffer).set(decoded);
  return buffer;
}

export async function hasPushSubscription(): Promise<boolean> {
  if (!isPushSupported()) return false;
  const registration = await navigator.serviceWorker.ready;
  return Boolean(await registration.pushManager.getSubscription());
}

export async function enablePushNotifications(userId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase no está configurado.');
  if (!isPushSupported()) throw new Error('Este navegador no admite notificaciones push.');
  if (!vapidPublicKey) throw new Error('Falta configurar la clave pública VAPID en la web.');
  if (Notification.permission === 'denied') {
    throw new Error('Las notificaciones están bloqueadas en el navegador. Actívalas desde los ajustes del sitio.');
  }

  const permission = Notification.permission === 'granted'
    ? 'granted'
    : await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('No se concedió permiso para mostrar notificaciones.');

  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  const createdSubscription = !subscription;
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeApplicationServerKey(vapidPublicKey),
    });
  }

  const serialized = subscription.toJSON();
  const p256dh = serialized.keys?.p256dh;
  const auth = serialized.keys?.auth;
  if (!subscription.endpoint || !p256dh || !auth) {
    if (createdSubscription) await subscription.unsubscribe();
    throw new Error('El navegador devolvió una suscripción push incompleta.');
  }

  const { error } = await supabase
    .from('push_subscriptions')
    .upsert(
      {
        user_id: userId,
        endpoint: subscription.endpoint,
        p256dh,
        auth,
        enabled: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'endpoint' },
    );

  if (error) {
    if (createdSubscription) await subscription.unsubscribe();
    throw new Error(`No se pudo guardar este dispositivo: ${error.message}`);
  }
}

export async function disablePushNotifications(): Promise<void> {
  if (!supabase || !isPushSupported()) return;

  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;

  const { error } = await supabase
    .from('push_subscriptions')
    .delete()
    .eq('endpoint', subscription.endpoint);
  if (error) throw new Error(`No se pudo retirar este dispositivo: ${error.message}`);

  const unsubscribed = await subscription.unsubscribe();
  if (!unsubscribed) throw new Error('El navegador no pudo retirar la suscripción de este dispositivo.');
}
