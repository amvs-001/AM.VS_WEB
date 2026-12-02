import { createContext, FormEvent, lazy, Suspense, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { defaultSiteVisibility, events, galleryAlbums, historyText, members, news, repertoire, siteSettings, socialLinks, sponsors, timeline } from './data/siteData';
import { fetchPublicData, isSupabaseConfigured, supabase, type PublicData } from './lib/supabase';
import { CookiePolicyPage, LegalNoticePage, PrivacyPolicyPage } from './components/LegalPages';
import MediaEmbed from './components/MediaEmbed';
import PageContentRenderer from './components/PageContentRenderer';
import { useCookiePreferences } from './components/CookiePreferences';
import type { EventItem, NewsItem, SiteVisibility } from './types';
import { parsePageContent } from './lib/customPageContent';
import type { AdminContentSection } from './components/AdminContentEditor';

const AdminContactRequests = lazy(() => import('./components/AdminContactRequests'));
const AdminContentEditor = lazy(() => import('./components/AdminContentEditor'));
const AdminPageManager = lazy(() => import('./components/AdminPageManager'));
const AdminUserRequests = lazy(() => import('./components/AdminUserRequests'));
const AdminMusicManager = lazy(() => import('./components/AdminMusicManager'));
const ComponentMusicArea = lazy(() => import('./components/ComponentMusicArea'));
const NotificationCenter = lazy(() => import('./components/NotificationCenter'));
const RehearsalManager = lazy(() => import('./components/RehearsalManager'));
const AdminOperations = lazy(() => import('./components/AdminOperations'));

const initialPublicData: PublicData = {
  source: 'local',
  siteSettings,
  maintenanceMode: false,
  maintenanceMessage: 'Estamos realizando tareas de mantenimiento. Volveremos pronto.',
  visibility: defaultSiteVisibility,
  customPages: [],
  socialLinks,
  events,
  news,
  repertoire,
  galleryAlbums,
  members,
  sponsors,
  timeline,
};

const PublicDataContext = createContext<PublicData>(initialPublicData);

function usePublicData() {
  return useContext(PublicDataContext);
}

function repertoireSlug(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function repertoirePath(item: { title: string }): string {
  return `/repertorio/${repertoireSlug(item.title)}`;
}

function newsSlug(item: NewsItem): string {
  return item.slug || item.title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || item.id;
}

function newsPath(item: NewsItem): string {
  return `/noticias/${encodeURIComponent(newsSlug(item))}`;
}

function parseEventDate(value: string | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
}

function eventDate(event: EventItem): Date | null {
  return parseEventDate(event.date ?? event.dateLabel);
}

function formatPublicDate(value: string | undefined): string {
  if (!value) return 'Fecha por anunciar';
  const date = parseEventDate(value) ?? new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('es-ES', { dateStyle: 'long' }).format(date);
}

function customPageDescription(content: string): string {
  const text = parsePageContent(content).flatMap((block) => {
    if (block.type === 'heading' || block.type === 'paragraph') return [block.text];
    if (block.type === 'list') return block.items;
    if (block.type === 'link') return [block.label];
    return [block.caption || block.alt];
  }).join(' ').replace(/\s+/g, ' ').trim();
  return text.slice(0, 160);
}

type Theme = 'light' | 'dark';

function readTheme(): Theme {
  try {
    return window.localStorage.getItem('amvs:theme') === 'dark' ? 'dark' : 'light';
  } catch (error) {
    console.error('No se pudo leer el tema visual guardado:', error);
    return 'light';
  }
}

function RouteMetadata() {
  const { pathname } = useLocation();
  const {
    repertoire: repertoireItems,
    customPages,
    siteSettings,
    events: eventItems,
    news: newsItems,
    maintenanceMode,
  } = usePublicData();

  useEffect(() => {
    const repertoireItem = repertoireItems.find((item) => repertoirePath(item) === pathname);
    const eventItem = eventItems.find((item) => `/actuaciones/${item.id}` === pathname);
    const newsItem = newsItems.find((item) => newsPath(item) === pathname);
    const customPage = customPages.find((item) => `/pagina/${item.slug}` === pathname);
    const pages: Record<string, { title: string; description: string }> = {
      '/': {
        title: 'AM Virgen de la Soledad de Doña Mencía | Web oficial',
        description: 'Web oficial de la AM Virgen de la Soledad de Doña Mencía: marchas cofrades, vídeos, repertorio, historia y actuaciones.',
      },
      '/historia': {
        title: 'Historia | AM Virgen de la Soledad de Doña Mencía',
        description: 'Conoce la historia y trayectoria de la Agrupación Musical Virgen de la Soledad de Doña Mencía desde sus inicios.',
      },
      '/repertorio': {
        title: 'Repertorio y marchas cofrades | AM Virgen de la Soledad',
        description: 'Escucha y descubre las marchas cofrades de la Agrupación Musical Virgen de la Soledad de Doña Mencía.',
      },
      '/noticias': {
        title: 'Noticias | AM Virgen de la Soledad de Doña Mencía',
        description: 'Últimas noticias y novedades de la Agrupación Musical Virgen de la Soledad de Doña Mencía.',
      },
      '/actuaciones': {
        title: 'Actuaciones | AM Virgen de la Soledad de Doña Mencía',
        description: 'Próximas actuaciones y eventos de la Agrupación Musical Virgen de la Soledad de Doña Mencía.',
      },
      '/galeria': {
        title: 'Galería | AM Virgen de la Soledad de Doña Mencía',
        description: 'Fotografías, vídeos y recuerdos de la Agrupación Musical Virgen de la Soledad de Doña Mencía.',
      },
      '/componentes': {
        title: 'Componentes | AM Virgen de la Soledad de Doña Mencía',
        description: 'Conoce a los componentes de la Agrupación Musical Virgen de la Soledad de Doña Mencía.',
      },
      '/patrocinadores': {
        title: 'Patrocinadores | AM Virgen de la Soledad',
        description: 'Colaboradores y patrocinadores de la Agrupación Musical Virgen de la Soledad de Doña Mencía.',
      },
      '/contacto': {
        title: 'Contacto y contratación | AM Virgen de la Soledad',
        description: 'Contacta con la Agrupación Musical Virgen de la Soledad de Doña Mencía para solicitar información o contratación.',
      },
      '/aviso-legal': {
        title: 'Aviso legal | AM Virgen de la Soledad',
        description: 'Información legal sobre la web de la Agrupación Musical Virgen de la Soledad de Doña Mencía.',
      },
      '/privacidad': {
        title: 'Política de privacidad | AM Virgen de la Soledad',
        description: 'Información sobre los datos personales tratados en la web de la Agrupación Musical Virgen de la Soledad.',
      },
      '/cookies': {
        title: 'Cookies y almacenamiento | AM Virgen de la Soledad',
        description: 'Información y controles de privacidad para el almacenamiento local y los reproductores externos de esta web.',
      },
    };
    const isPrivateRoute = pathname.startsWith('/admin')
      || pathname === '/registro'
      || pathname === '/zona-componente';
    const isNotFound = !pages[pathname] && !repertoireItem && !eventItem && !newsItem && !customPage && !isPrivateRoute;
    const page = newsItem
      ? {
          title: `${newsItem.title} | Noticias | AM Virgen de la Soledad`,
          description: newsItem.summary || `Noticias de la Agrupación Musical Virgen de la Soledad: ${newsItem.title}.`,
        }
      : eventItem
        ? {
            title: `${eventItem.title} | Actuaciones | AM Virgen de la Soledad`,
            description: eventItem.description || `Detalles de la actuación ${eventItem.title} de la Agrupación Musical Virgen de la Soledad.`,
          }
      : repertoireItem
      ? {
          title: `${repertoireItem.title} | Marcha cofrade | AM Virgen de la Soledad`,
          description: repertoireItem.description
            || `Escucha ${repertoireItem.title}, marcha del repertorio de la Agrupación Musical Virgen de la Soledad de Doña Mencía.`,
        }
      : customPage
        ? {
            title: `${customPage.title} | ${siteSettings.siglas}`,
            description: customPage.subtitle || customPageDescription(customPage.content),
          }
      : pages[pathname] ?? (isNotFound
        ? {
            title: 'Página no encontrada | AM VS',
            description: 'La página solicitada no existe o ya no está disponible en la web de AM VS.',
          }
        : {
            title: `${siteSettings.siglas} | ${siteSettings.name}`,
            description: `Web oficial de ${siteSettings.name}, agrupación musical de Doña Mencía.`,
          });
    const isAdminRoute = pathname.startsWith('/admin');
    const metadata = maintenanceMode && !isAdminRoute
      ? {
          title: 'Mantenimiento temporal | AM VS',
          description: 'La web de AM VS está temporalmente en mantenimiento.',
        }
      : page;
    const siteUrl = (import.meta.env.VITE_SITE_URL || window.location.origin).replace(/\/+$/, '');
    const canonicalUrl = `${siteUrl}${pathname}`;
    document.title = metadata.title;

    const updateMeta = (attribute: string, key: string, content: string) => {
      let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
      if (!element) {
        element = document.createElement('meta');
        element.setAttribute(attribute, key);
        document.head.appendChild(element);
      }
      element.content = content;
    };

    updateMeta('name', 'description', metadata.description);
    updateMeta('property', 'og:title', metadata.title);
    updateMeta('property', 'og:description', metadata.description);
    updateMeta('property', 'og:url', canonicalUrl);
    updateMeta('name', 'twitter:title', metadata.title);
    updateMeta('name', 'twitter:description', metadata.description);
    updateMeta(
      'name',
      'robots',
      isPrivateRoute || isNotFound || (maintenanceMode && !isAdminRoute) ? 'noindex, nofollow' : 'index, follow',
    );

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;
  }, [pathname, repertoireItems, customPages, siteSettings.name, siteSettings.siglas, eventItems, newsItems, maintenanceMode]);

  return null;
}

let lastTrackedPublicPath = '';

function PublicPageViewTracker({ isLoading }: { isLoading: boolean }) {
  const { pathname } = useLocation();
  const { maintenanceMode } = usePublicData();

  useEffect(() => {
    const isLocalHost = ['localhost', '127.0.0.1'].includes(window.location.hostname)
      || window.location.hostname.endsWith('.local');
    if (
      !supabase
      || isLoading
      || maintenanceMode
      || isLocalHost
      || pathname.startsWith('/admin')
      || pathname.startsWith('/registro')
      || pathname.startsWith('/zona-componente')
      || lastTrackedPublicPath === pathname
    ) {
      return;
    }

    lastTrackedPublicPath = pathname;
    const width = window.innerWidth;
    const device = width < 640 ? 'mobile' : width < 1024 ? 'tablet' : 'desktop';
    void supabase.rpc('record_public_page_view', { p_path: pathname, p_device: device })
      .then(({ error }) => {
        if (error) console.error(`No se pudo registrar la vista pública de ${pathname}:`, error.message);
      });
  }, [isLoading, maintenanceMode, pathname]);

  return null;
}

function SocialIcon({ label }: { label: string }) {
  const name = label.toLowerCase();
  if (name.includes('instagram')) {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="18" cy="6" r="1" className="icon-fill" /></svg>;
  }
  if (name.includes('youtube')) {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path className="icon-fill" d="M23 7.2a3 3 0 0 0-2.1-2.1C19 4.6 12 4.6 12 4.6s-7 0-8.9.5A3 3 0 0 0 1 7.2 31 31 0 0 0 .5 12a31 31 0 0 0 .5 4.8 3 3 0 0 0 2.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 23.5 12a31 31 0 0 0-.5-4.8ZM9.7 15.3V8.7l5.8 3.3-5.8 3.3Z" /></svg>;
  }
  if (name.includes('facebook')) {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path className="icon-fill" d="M13.5 21v-8h2.7l.4-3h-3.1V8.1c0-.9.3-1.5 1.6-1.5h1.7V3.9c-.3 0-1.3-.1-2.4-.1-2.4 0-4.1 1.5-4.1 4.2V10H7.5v3h2.8v8h3.2Z" /></svg>;
  }
  if (name.includes('tiktok')) {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path className="icon-fill" d="M19.6 7.1a5.8 5.8 0 0 1-3.5-1.2v8.2a5.7 5.7 0 1 1-5.7-5.7c.4 0 .8 0 1.2.1v3.2a2.6 2.6 0 1 0 1.5 2.4V2.5h3.1c.3 2.2 1.8 3.9 4 4.3v3.1a8.8 8.8 0 0 1-.6 0Z" /></svg>;
  }
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></svg>;
}

function TabPositionRestoration() {
  const { pathname, search, hash } = useLocation();
  const { source } = usePublicData();

  useEffect(() => {
    const storageKey = `amvs:scroll-position:${pathname}`;
    const activeTabKey = 'amvs:active-tab-state';
    const route = `${pathname}${search}${hash}`;
    const previousScrollRestoration = window.history.scrollRestoration;
    let saveTimer = 0;
    let restorationTimers: number[] = [];

    type ActiveTabState = {
      route: string;
      scrollY: number;
      hiddenAt: number | null;
    };

    const readActiveTabState = (): ActiveTabState | null => {
      try {
        const stored = window.sessionStorage.getItem(activeTabKey);
        if (!stored) return null;
        const parsed: unknown = JSON.parse(stored);
        if (
          typeof parsed === 'object'
          && parsed !== null
          && 'route' in parsed
          && typeof parsed.route === 'string'
          && 'scrollY' in parsed
          && typeof parsed.scrollY === 'number'
          && Number.isFinite(parsed.scrollY)
          && 'hiddenAt' in parsed
          && (typeof parsed.hiddenAt === 'number' || parsed.hiddenAt === null)
        ) {
          return {
            route: parsed.route,
            scrollY: parsed.scrollY,
            hiddenAt: parsed.hiddenAt,
          };
        }
        return null;
      } catch (error) {
        console.error('No se pudo leer el estado de navegación de la pestaña:', error);
        return null;
      }
    };

    const saveState = (scrollY: number, hiddenAt: number | null) => {
      const state: ActiveTabState = { route, scrollY, hiddenAt };
      try {
        window.sessionStorage.setItem(storageKey, String(scrollY));
        window.sessionStorage.setItem(activeTabKey, JSON.stringify(state));
      } catch (error) {
        console.error('No se pudo guardar el estado de navegación de la pestaña:', error);
      }
    };

    const savePosition = () => {
      window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => {
        const previousState = readActiveTabState();
        saveState(window.scrollY, previousState?.hiddenAt ?? null);
      }, 120);
    };

    const saveImmediately = (hiddenAt: number | null = null) => {
      window.clearTimeout(saveTimer);
      saveState(window.scrollY, hiddenAt);
    };

    const restorePosition = (targetPosition?: number) => {
      const activeState = readActiveTabState();
      const savedPosition = targetPosition ?? (() => {
        try {
          return Number(window.sessionStorage.getItem(storageKey));
        } catch (error) {
          console.error('No se pudo leer la posición de la página:', error);
          return Number.NaN;
        }
      })();
      if (!Number.isFinite(savedPosition) || savedPosition <= 0) return;

      restorationTimers.forEach((timer) => window.clearTimeout(timer));
      restorationTimers = [];
      const retryDelays = [0, 120, 400, 900];
      retryDelays.forEach((delay) => {
        const timer = window.setTimeout(() => {
          window.requestAnimationFrame(() => {
            window.scrollTo({ top: savedPosition, behavior: 'auto' });
          });
        }, delay);
        restorationTimers.push(timer);
      });

      if (activeState?.hiddenAt !== null && activeState?.hiddenAt !== undefined) {
        saveState(savedPosition, null);
      }
    };

    const restoreActiveRoute = () => {
      const activeState = readActiveTabState();
      const savedForCurrentRoute = activeState
        && activeState.route === route
        && activeState.hiddenAt !== null
        && Date.now() - activeState.hiddenAt < 10 * 60 * 1000;
      restorePosition(savedForCurrentRoute ? activeState.scrollY : undefined);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        saveImmediately(Date.now());
      } else {
        restoreActiveRoute();
      }
    };

    const handlePageShow = () => {
      restoreActiveRoute();
    };

    const handleBlur = () => saveImmediately();
    const handlePageHide = () => saveImmediately(Date.now());

    window.history.scrollRestoration = 'manual';

    const initialActiveState = readActiveTabState();
    const savedForCurrentRoute = initialActiveState
      && initialActiveState.route === route
      && initialActiveState.hiddenAt !== null
      && Date.now() - initialActiveState.hiddenAt < 10 * 60 * 1000;
    restorePosition(savedForCurrentRoute ? initialActiveState.scrollY : undefined);
    if (savedForCurrentRoute) saveState(initialActiveState.scrollY, null);
    else saveImmediately();

    window.addEventListener('scroll', savePosition, { passive: true });
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', restoreActiveRoute);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.history.scrollRestoration = previousScrollRestoration;
      window.clearTimeout(saveTimer);
      restorationTimers.forEach((timer) => window.clearTimeout(timer));
      window.removeEventListener('scroll', savePosition);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', restoreActiveRoute);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [hash, pathname, search, source]);

  return null;
}

const navItems = [
  { to: '/', label: 'Inicio' },
  { to: '/historia', label: 'Historia', visibilityKey: 'history' as const },
  { to: '/repertorio', label: 'Repertorio', visibilityKey: 'repertoire' as const },
  { to: '/noticias', label: 'Noticias' },
  { to: '/actuaciones', label: 'Actuaciones', visibilityKey: 'events' as const },
  { to: '/galeria', label: 'Galería', visibilityKey: 'gallery' as const },
  { to: '/componentes', label: 'Componentes', visibilityKey: 'members' as const },
  { to: '/patrocinadores', label: 'Patrocinadores', visibilityKey: 'sponsors' as const },
  { to: '/contacto', label: 'Contacto', visibilityKey: 'contact' as const },
];

type AdminPageView =
  | 'contact-requests'
  | 'users'
  | 'music'
  | 'pages'
  | 'content'
  | 'rehearsals'
  | 'notifications'
  | 'notice'
  | 'activity'
  | 'status'
  | 'analytics'
  | 'maintenance';

type AdminPageConfig = {
  path: string;
  title: string;
  description: string;
  group: string;
  view: AdminPageView;
  sectionFilter?: AdminContentSection;
  superadminOnly?: boolean;
};

const adminPageConfigs: AdminPageConfig[] = [
  { path: 'noticias', title: 'Noticias', description: 'Crea, programa y publica noticias.', group: 'Contenido del sitio', view: 'content', sectionFilter: 'news' },
  { path: 'textos', title: 'Textos y datos del sitio', description: 'Edita la información general, portada, contacto y redes.', group: 'Contenido del sitio', view: 'content', sectionFilter: 'site_settings', superadminOnly: true },
  { path: 'historia', title: 'Historia', description: 'Actualiza los hitos y textos de la historia.', group: 'Contenido del sitio', view: 'content', sectionFilter: 'timeline' },
  { path: 'actuaciones', title: 'Actuaciones', description: 'Gestiona la agenda y el repertorio de cada actuación.', group: 'Contenido del sitio', view: 'content', sectionFilter: 'events' },
  { path: 'repertorio', title: 'Repertorio', description: 'Edita las fichas y los recursos públicos de las marchas.', group: 'Contenido del sitio', view: 'content', sectionFilter: 'repertoire' },
  { path: 'galeria', title: 'Álbumes de galería', description: 'Crea y actualiza álbumes y sus portadas.', group: 'Contenido del sitio', view: 'content', sectionFilter: 'gallery_albums' },
  { path: 'galeria-media', title: 'Fotos y vídeos', description: 'Organiza los elementos multimedia de los álbumes.', group: 'Contenido del sitio', view: 'content', sectionFilter: 'gallery_items' },
  { path: 'componentes', title: 'Directorio de componentes', description: 'Edita las fichas públicas del directorio.', group: 'Contenido del sitio', view: 'content', sectionFilter: 'members' },
  { path: 'patrocinadores', title: 'Patrocinadores', description: 'Gestiona la información pública de patrocinadores.', group: 'Contenido del sitio', view: 'content', sectionFilter: 'sponsors' },
  { path: 'paginas', title: 'Páginas y navegación', description: 'Crea páginas personalizadas y controla su visibilidad.', group: 'Contenido del sitio', view: 'pages' },
  { path: 'solicitudes', title: 'Solicitudes de contratación', description: 'Revisa y gestiona las solicitudes recibidas.', group: 'Gestión de la agrupación', view: 'contact-requests' },
  { path: 'usuarios', title: 'Usuarios y solicitudes', description: 'Revisa solicitudes de componentes y administra sus roles.', group: 'Gestión de la agrupación', view: 'users' },
  { path: 'musica', title: 'Gestión musical', description: 'Administra voces, asignaciones y recursos privados.', group: 'Gestión de la agrupación', view: 'music' },
  { path: 'ensayos', title: 'Ensayos', description: 'Programa ensayos y consulta el calendario interno.', group: 'Gestión de la agrupación', view: 'rehearsals' },
  { path: 'notificaciones', title: 'Centro de notificaciones', description: 'Consulta tus avisos y configura tus preferencias.', group: 'Herramientas internas', view: 'notifications' },
  { path: 'avisos', title: 'Avisos privados', description: 'Envía avisos dentro de la web a componentes activos.', group: 'Herramientas internas', view: 'notice' },
  { path: 'actividad', title: 'Registro de actividad', description: 'Consulta los cambios administrativos recientes.', group: 'Herramientas internas', view: 'activity' },
  { path: 'estado', title: 'Estado y respaldos', description: 'Consulta el estado de los servicios y el historial de copias.', group: 'Superadministración', view: 'status', superadminOnly: true },
  { path: 'estadisticas', title: 'Estadísticas', description: 'Consulta las vistas agregadas del sitio.', group: 'Superadministración', view: 'analytics', superadminOnly: true },
  { path: 'mantenimiento', title: 'Modo mantenimiento', description: 'Controla el aviso temporal de mantenimiento.', group: 'Superadministración', view: 'maintenance', superadminOnly: true },
];

function AccountNavigation() {
  const [session, setSession] = useState<Awaited<ReturnType<NonNullable<typeof supabase>['auth']['getSession']>>['data']['session']>(null);
  const [profile, setProfile] = useState<{ rol: string; es_componente: boolean } | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let isMounted = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!isMounted) return;
      if (error) {
        console.error('No se pudo comprobar la sesión del menú:', error);
        return;
      }
      setSession(data.session);
    });
    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!supabase || !session) {
      setProfile(null);
      return;
    }
    let isMounted = true;
    void supabase.from('profiles').select('rol, es_componente').eq('id', session.user.id).maybeSingle()
      .then(({ data, error }) => {
        if (!isMounted) return;
        if (error) {
          console.error('No se pudo cargar el rol para el menú:', error);
          setProfile(null);
          return;
        }
        setProfile(data);
      });
    return () => {
      isMounted = false;
    };
  }, [session]);

  if (!session) {
    return (
      <>
        <NavLink to="/zona-componente" className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>Mi zona</NavLink>
        <NavLink to="/admin" className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>Acceso</NavLink>
      </>
    );
  }

  const isAdmin = profile?.rol === 'Administrador' || profile?.rol === 'Superadministrador';
  const label = profile?.rol === 'Superadministrador'
    ? 'Panel superadmin'
    : profile?.rol === 'Administrador'
      ? 'Panel admin'
      : profile?.rol === 'Componente' || profile?.es_componente
        ? 'Mi zona'
        : 'Mi cuenta';

  return (
    <>
      <NavLink
        to={isAdmin ? '/admin' : '/zona-componente'}
        className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
      >
        {label}
      </NavLink>
      {isAdmin && profile?.es_componente ? (
        <NavLink to="/zona-componente" className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>
          Mi zona
        </NavLink>
      ) : null}
    </>
  );
}

function AdminDashboard({
  role,
  publicData,
}: {
  role: string;
  publicData: PublicData;
}) {
  const visiblePages = adminPageConfigs.filter((page) => !page.superadminOnly || role === 'Superadministrador');
  const groups = [...new Set(visiblePages.map((page) => page.group))];

  return (
    <>
      <div className="admin-summary">
        <div className="summary-card"><span>Noticias</span><strong>{publicData.news.length}</strong></div>
        <div className="summary-card"><span>Actuaciones</span><strong>{publicData.events.length}</strong></div>
        <div className="summary-card"><span>Repertorio</span><strong>{publicData.repertoire.length}</strong></div>
        <div className="summary-card"><span>Tu rol interno</span><strong>{role}</strong></div>
      </div>
      <div className="admin-module-groups">
        {groups.map((group) => (
          <section className="admin-module-group" key={group}>
            <h2>{group}</h2>
            <div className="admin-module-grid">
              {visiblePages.filter((page) => page.group === group).map((page) => (
                <Link className="admin-module-card" to={`/admin/${page.path}`} key={page.path}>
                  <strong>{page.title}</strong>
                  <span>{page.description}</span>
                  <span className="admin-module-open">Abrir sección <span aria-hidden="true">→</span></span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

function App() {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [publicData, setPublicData] = useState(initialPublicData);
  const [connectionError, setConnectionError] = useState('');
  const [isLoading, setIsLoading] = useState(isSupabaseConfigured);
  const { openCookieSettings } = useCookiePreferences();
  const maintenanceVisible = !isLoading
    && publicData.maintenanceMode
    && !location.pathname.startsWith('/admin');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try {
      window.localStorage.setItem('amvs:theme', theme);
    } catch (error) {
      console.error('No se pudo guardar el tema visual:', error);
    }
  }, [theme]);

  useEffect(() => {
    let isMounted = true;

    fetchPublicData()
      .then((data) => {
        if (isMounted) setPublicData(data);
      })
      .catch((error: unknown) => {
        console.error('No se pudieron cargar los datos públicos:', error);
        if (isMounted) {
          setConnectionError(error instanceof Error ? error.message : 'Error desconocido al conectar con Supabase.');
        }
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const refreshPublicData = () => {
    void fetchPublicData()
      .then((data) => {
        setPublicData(data);
        setConnectionError('');
      })
      .catch((error: unknown) => {
        console.error('No se pudieron actualizar los datos públicos:', error);
        setConnectionError(error instanceof Error ? error.message : 'Error desconocido al actualizar los datos.');
      });
  };

  return (
    <PublicDataContext.Provider value={publicData}>
    <TabPositionRestoration />
    <RouteMetadata />
    <PublicPageViewTracker isLoading={isLoading} />
    {maintenanceVisible ? (
      <MaintenancePage message={publicData.maintenanceMessage} />
    ) : (
    <div className="app-shell">
      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" className="brand" aria-label="Inicio de la Agrupación Musical Virgen de la Soledad">
            <img src={publicData.siteSettings.logoUrl || `${import.meta.env.BASE_URL}escudoAM.png`} alt="Escudo de la Agrupación Musical Virgen de la Soledad" className="brand-logo" />
            <div>
              <span className="brand-name">AM VS</span>
              <small>{publicData.siteSettings.name}</small>
            </div>
          </Link>

          <button
            type="button"
            className="menu-toggle"
            aria-label="Abrir menú de navegación"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((current) => !current)}
          >
            ☰
          </button>

          <nav className={`site-nav ${mobileOpen ? 'is-open' : ''}`} aria-label="Menú principal">
            {navItems.map((item) => (
              item.visibilityKey && !publicData.visibility[item.visibilityKey] ? null :
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
                onClick={() => setMobileOpen(false)}
              >
                {item.label}
              </NavLink>
            ))}
            <AccountNavigation />
            {publicData.customPages.map((page) => (
              <NavLink
                key={page.id}
                to={`/pagina/${page.slug}`}
                className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
                onClick={() => setMobileOpen(false)}
              >
                {page.title}
              </NavLink>
            ))}
            <button
              type="button"
              className="theme-toggle"
              aria-pressed={theme === 'dark'}
              onClick={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')}
            >
              {theme === 'dark' ? '☀ Modo claro' : '☾ Modo oscuro'}
            </button>
          </nav>
        </div>
      </header>

      <main className="page-shell">
        {isLoading ? <p className="connection-banner" role="status">Conectando con Supabase…</p> : null}
        {connectionError ? <p className="connection-banner error-text" role="alert">{connectionError} Se mantienen los datos locales de respaldo.</p> : null}
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/historia" element={<VisiblePage page="history"><HistoryPage /></VisiblePage>} />
          <Route path="/repertorio" element={<VisiblePage page="repertoire"><RepertoirePage /></VisiblePage>} />
          <Route path="/repertorio/:slug" element={<VisiblePage page="repertoire"><RepertoireDetailPage /></VisiblePage>} />
          <Route path="/noticias" element={<NewsPage />} />
          <Route path="/noticias/:slug" element={<NewsDetailPage />} />
          <Route path="/actuaciones" element={<VisiblePage page="events"><EventsPage /></VisiblePage>} />
          <Route path="/actuaciones/:eventId" element={<VisiblePage page="events"><EventDetailPage /></VisiblePage>} />
          <Route path="/galeria" element={<VisiblePage page="gallery"><GalleryPage /></VisiblePage>} />
          <Route path="/componentes" element={<VisiblePage page="members"><MembersPage /></VisiblePage>} />
          <Route path="/patrocinadores" element={<VisiblePage page="sponsors"><SponsorsPage /></VisiblePage>} />
          <Route path="/contacto" element={<VisiblePage page="contact"><ContactPage /></VisiblePage>} />
          <Route path="/aviso-legal" element={<LegalNoticePage settings={publicData.siteSettings} />} />
          <Route path="/privacidad" element={<PrivacyPolicyPage settings={publicData.siteSettings} />} />
          <Route path="/cookies" element={<CookiePolicyPage onOpenPreferences={openCookieSettings} />} />
          <Route path="/pagina/:slug" element={<CustomPageRoute />} />
          <Route
            path="/admin/*"
            element={(
              <Suspense fallback={<div className="container section-page"><p role="status">Cargando el panel de administraci?n?</p></div>}>
                <AdminPage onPublished={refreshPublicData} />
              </Suspense>
            )}
          />
          <Route path="/registro" element={<SignupPage />} />
          <Route path="/zona-componente" element={<ComponentAreaPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>

      <footer className="site-footer">
        <div className="container footer-grid">
          <div>
            <h3>{publicData.siteSettings.siglas}</h3>
            <p>{publicData.siteSettings.name}</p>
            <p>{publicData.siteSettings.locality}</p>
          </div>
          <div>
            <h4>Contacto</h4>
            <p>{publicData.siteSettings.publicPhone}</p>
            <p>{publicData.siteSettings.rehearsalAddress}</p>
          </div>
          <div>
            <h4>Redes</h4>
            <ul className="footer-links">
              {publicData.socialLinks.map((social) => (
                <li key={social.label}>
                  <a className="social-icon-link" href={social.url} target="_blank" rel="noreferrer" aria-label={social.label} title={social.label}>
                    <SocialIcon label={social.label} />
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h4>Información</h4>
            <ul className="legal-links">
              <li><Link to="/aviso-legal">Aviso legal</Link></li>
              <li><Link to="/privacidad">Privacidad</Link></li>
              <li><Link to="/cookies">Cookies</Link></li>
              <li><button type="button" onClick={openCookieSettings}>Configurar privacidad</button></li>
            </ul>
          </div>
        </div>
        <div className="container footer-bottom">
          <p>© 2026 AM Virgen de la Soledad · Desarrollado por Francis Cobo</p>
        </div>
      </footer>
    </div>
    )}
    </PublicDataContext.Provider>
  );
}

function HomePage() {
  const { siteSettings: settings, news: publishedNews, events: publishedEvents, visibility } = usePublicData();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const featuredEvent = publishedEvents
    .filter((event) => {
      const date = eventDate(event);
      return event.status === 'proxima' && (!date || date >= today);
    })
    .sort((a, b) => {
      const firstDate = eventDate(a)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const secondDate = eventDate(b)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      return firstDate - secondDate;
    })[0];
  const facts = [
    { label: 'Año de fundación', value: String(settings.foundationYear) },
    { label: 'Director actual', value: settings.currentDirector },
    { label: 'Localidad', value: settings.locality },
    { label: 'Valores', value: settings.values.join(', ') },
  ];

  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <span className="eyebrow">Agrupación Musical</span>
            <h1>{settings.name}</h1>
            <p>
              {settings.homeIntro}
            </p>
            {visibility.history || visibility.contact ? (
              <div className="hero-actions">
                {visibility.history ? <Link to="/historia" className="button primary">Nuestra historia</Link> : null}
                {visibility.contact ? <Link to="/contacto" className="button secondary">Solicitar contratación</Link> : null}
              </div>
            ) : null}
          </div>
          <div className="hero-panel">
            <img src={settings.logoUrl || `${import.meta.env.BASE_URL}escudoAM.png`} alt="Escudo de la Agrupación Musical Virgen de la Soledad" />
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-heading">
            <span className="eyebrow">Identidad</span>
            <h2>Valores de la agrupación</h2>
          </div>
          <div className="card-grid three-col">
            {settings.values.map((value) => (
              <article key={value} className="feature-card">
                <div className="feature-icon">✦</div>
                <h3>{value}</h3>
                <p>Base espiritual, musical y cultural que guía la identidad de la AM VS.</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section alt">
        <div className="container">
          <div className="section-heading">
            <span className="eyebrow">Datos</span>
            <h2>Información oficial</h2>
          </div>
          <div className="stats-grid">
            {facts.map((fact) => (
              <div key={fact.label} className="stat-card">
                <span>{fact.label}</span>
                <strong>{fact.value}</strong>
              </div>
            ))}
          </div>
        </div>
      </section>

      {visibility.events ? <section className="section">
        <div className="container">
          <div className="section-heading split">
            <div>
              <span className="eyebrow">Actuación habitual</span>
              <h2>{featuredEvent?.title ?? 'Próximas actuaciones'}</h2>
            </div>
            <Link to="/actuaciones" className="button secondary text-button">
              Ver todas las actuaciones
            </Link>
          </div>
          {featuredEvent ? (
            <div className="feature-banner">
              <div>
                <h3><Link to={`/actuaciones/${featuredEvent.id}`}>{featuredEvent.title}</Link></h3>
                <p>{featuredEvent.description}</p>
                <p>{formatPublicDate(featuredEvent.date)}{featuredEvent.time ? ` · ${featuredEvent.time.slice(0, 5)}` : ''}</p>
              </div>
              <span className={`badge ${featuredEvent.status}`}>{featuredEvent.status}</span>
            </div>
          ) : <div className="empty-state"><p>No hay próximas actuaciones anunciadas por el momento.</p></div>}
        </div>
      </section> : null}

      <section className="section alt">
        <div className="container">
          <div className="section-heading">
            <span className="eyebrow">Actualidad</span>
            <h2>Últimas noticias</h2>
          </div>
          {publishedNews.length === 0 ? (
            <div className="empty-state">
              <p>En este momento no hay noticias publicadas. El contenido informativo se incorporará desde el panel privado cuando sea necesario.</p>
            </div>
          ) : (
            <div className="card-grid three-col">
              {publishedNews.slice(0, 3).map((item) => (
                <article key={item.id} className="feature-card">
                  <span className="card-tag">{item.category}</span>
                  <NewsMedia item={item} />
                  <h3><Link to={newsPath(item)}>{item.title}</Link></h3>
                  <p>{item.summary}</p>
                  <Link className="button secondary" to={newsPath(item)}>Leer noticia</Link>
                </article>
              ))}
            </div>
          )}
          {publishedNews.length > 0 ? <Link className="button secondary" to="/noticias">Ver todas las noticias</Link> : null}
        </div>
      </section>
    </>
  );
}

function HistoryPage() {
  const { timeline: historyTimeline, siteSettings: settings } = usePublicData();

  return (
    <div className="container section-page">
      <PageHeader title="Historia" subtitle="Trayectoria y evolución de la Agrupación Musical Virgen de la Soledad" />
      <div className="story-block">
        <p>{settings.history || historyText}</p>
      </div>
      <div className="timeline">
        {historyTimeline.map((item) => (
          <article key={item.id} className="timeline-item">
            <span className="timeline-year">{item.year}</span>
            <div>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function VisiblePage({ page, children }: { page: keyof SiteVisibility; children: ReactNode }) {
  const { visibility } = usePublicData();
  return visibility[page] ? children : <NotFoundPage />;
}

function CustomPageRoute() {
  const { slug } = useParams();
  const { customPages } = usePublicData();
  const page = customPages.find((item) => item.slug === slug);

  if (!page) return <NotFoundPage />;

  return (
    <div className="container section-page">
      <PageHeader title={page.title} subtitle={page.subtitle || 'AM Virgen de la Soledad'} />
      <PageContentRenderer blocks={parsePageContent(page.content)} />
    </div>
  );
}

function RepertoirePage() {
  const { repertoire: allRepertoireItems, visibility } = usePublicData();
  const repertoireItems = allRepertoireItems.filter((item) =>
    visibility.repertoireMarches || item.category.toLowerCase() !== 'marcha',
  );

  return (
    <div className="container section-page">
      <PageHeader title="Repertorio" subtitle="Composiciones y marchas de la agrupación" />
      {repertoireItems.length === 0 ? (
        <div className="empty-state large">
          <p>El repertorio se actualizará próximamente.</p>
        </div>
      ) : (
        <div className="card-grid four-col">
          {repertoireItems.map((item) => (
            <article key={item.id} className="repertoire-card">
              <span className="card-tag">{item.category}</span>
              <h3><Link to={repertoirePath(item)}>{item.title}</Link></h3>
              <p>{item.author}</p>
              {item.description ? <small>{item.description}</small> : null}
              {item.videoUrl ? <MediaEmbed url={item.videoUrl} title={`Vídeo de ${item.title}`} /> : null}
              {!item.videoUrl && item.audioUrl ? <MediaEmbed url={item.audioUrl} title={`Audio de ${item.title}`} /> : null}
              {!item.videoUrl && !item.audioUrl && item.imageUrl ? <img className="repertoire-media" src={item.imageUrl} alt={item.title} loading="lazy" /> : null}
              <Link className="button secondary repertoire-detail-link" to={repertoirePath(item)}>Ver ficha y multimedia</Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function RepertoireDetailPage() {
  const { slug } = useParams();
  const { repertoire: repertoireItems, visibility } = usePublicData();
  const item = repertoireItems.find((entry) => repertoireSlug(entry.title) === slug);

  if (!item) return <NotFoundPage />;
  if (!visibility.repertoireMarches && item.category.toLowerCase() === 'marcha') return <NotFoundPage />;
  const media = [
    { url: item.videoUrl, label: 'Vídeo' },
    { url: item.audioUrl, label: 'Audio' },
    { url: item.imageUrl, label: 'Imagen' },
  ].filter((entry): entry is { url: string; label: string } => Boolean(entry.url));

  return (
    <div className="container section-page">
      <PageHeader title={item.title} subtitle={[item.category, item.author].filter(Boolean).join(' · ')} />
      <article className="repertoire-detail">
        {item.description ? <p>{item.description}</p> : null}
        {media.length ? (
          <div className="repertoire-detail-media">
            {media.map((entry) => (
              <section key={entry.label}>
                <h2>{entry.label}</h2>
                <MediaEmbed url={entry.url} title={`${entry.label} de ${item.title}`} />
              </section>
            ))}
          </div>
        ) : <p className="empty-state">Todavía no hay archivos multimedia para esta marcha.</p>}
        <Link to="/repertorio" className="button secondary">Volver al repertorio</Link>
      </article>
    </div>
  );
}

type AgendaView = 'month' | 'week' | 'day' | 'list';
type AgendaStatusFilter = 'all' | 'upcoming' | 'past' | 'cancelled';

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function startOfWeek(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

function shiftDate(date: Date, view: AgendaView, amount: number): Date {
  const shifted = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (view === 'month') shifted.setMonth(shifted.getMonth() + amount);
  else shifted.setDate(shifted.getDate() + amount * (view === 'week' ? 7 : 1));
  return shifted;
}

function AgendaEventCard({ event }: { event: EventItem }) {
  const dateLabel = event.date ? formatPublicDate(event.date) : event.dateLabel;
  return (
    <article className="event-card">
      <div className="event-card-header">
        <h3><Link to={`/actuaciones/${encodeURIComponent(event.id)}`}>{event.title}</Link></h3>
        <span className={`badge ${event.status}`}>{event.status}</span>
      </div>
      <p>{event.description}</p>
      <ul className="event-meta">
        <li>Tipo: {event.type}</li>
        {event.venue ? <li>Lugar: {event.venue}</li> : null}
        {event.location ? <li>Localidad: {event.location}</li> : null}
        <li>Fecha: {dateLabel}{event.time ? ` · ${event.time.slice(0, 5)}` : ''}</li>
      </ul>
      <Link className="button secondary" to={`/actuaciones/${encodeURIComponent(event.id)}`}>Detalles y repertorio</Link>
    </article>
  );
}

function EventsPage() {
  const { events: eventItems } = usePublicData();
  const [view, setView] = useState<AgendaView>('list');
  const [statusFilter, setStatusFilter] = useState<AgendaStatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const types = useMemo(
    () => [...new Set(eventItems.map((event) => event.type).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
    [eventItems],
  );
  const filteredEvents = useMemo(() => eventItems
    .filter((event) => typeFilter === 'all' || event.type === typeFilter)
    .filter((event) => {
      const date = eventDate(event);
      if (statusFilter === 'cancelled') return event.status === 'cancelada';
      if (statusFilter === 'upcoming') return event.status === 'proxima' && (!date || date >= today);
      if (statusFilter === 'past') return event.status === 'celebrada' || Boolean(date && date < today);
      return true;
    })
    .sort((a, b) => {
      const firstDate = eventDate(a)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const secondDate = eventDate(b)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      return firstDate - secondDate || a.title.localeCompare(b.title, 'es');
    }), [eventItems, statusFilter, typeFilter]);
  const datedEvents = filteredEvents.filter((event) => eventDate(event));
  const undatedCount = filteredEvents.length - datedEvents.length;
  const monthLabel = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(selectedDate);
  const weekStart = startOfWeek(selectedDate);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);
  const weekLabel = `${formatPublicDate(dateKey(weekStart))} – ${formatPublicDate(dateKey(weekEnd))}`;
  const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const firstDay = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
  const monthOffset = (firstDay.getDay() + 6) % 7;
  const monthDayCount = new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 0).getDate();
  const monthCellCount = Math.ceil((monthOffset + monthDayCount) / 7) * 7;
  const monthDates = Array.from({ length: monthCellCount }, (_, index) =>
    new Date(selectedDate.getFullYear(), selectedDate.getMonth(), index - monthOffset + 1));
  const weekDates = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStart);
    date.setDate(date.getDate() + index);
    return date;
  });
  const dateEvents = (date: Date) => datedEvents.filter((event) => {
    const eventDay = eventDate(event);
    return eventDay ? dateKey(eventDay) === dateKey(date) : false;
  });

  function navigateAgenda(direction: -1 | 1) {
    setSelectedDate((current) => shiftDate(current, view, direction));
  }

  return (
    <div className="container section-page">
      <PageHeader title="Agenda de actuaciones" subtitle="Consulta las próximas actuaciones y el archivo de eventos de la agrupación" />
      {eventItems.length === 0 ? (
        <div className="empty-state large"><p>Próximamente se anunciarán nuevas actuaciones.</p></div>
      ) : (
        <>
          <div className="agenda-toolbar">
            <div className="agenda-view-controls" role="group" aria-label="Vista de la agenda">
              {([
                ['month', 'Mes'],
                ['week', 'Semana'],
                ['day', 'Día'],
                ['list', 'Lista'],
              ] as const).map(([value, label]) => (
                <button key={value} type="button" className={`button ${view === value ? 'primary' : 'secondary'}`} aria-pressed={view === value} onClick={() => setView(value)}>{label}</button>
              ))}
            </div>
            <div className="agenda-filters">
              <label>
                Tipo de evento
                <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
                  <option value="all">Todos los tipos</option>
                  {types.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
              </label>
              <label>
                Periodo
                <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as AgendaStatusFilter)}>
                  <option value="all">Todos</option>
                  <option value="upcoming">Próximos</option>
                  <option value="past">Archivo de eventos pasados</option>
                  <option value="cancelled">Cancelados</option>
                </select>
              </label>
            </div>
          </div>

          {view !== 'list' ? (
            <div className="agenda-date-navigation">
              <button type="button" className="button secondary" aria-label="Periodo anterior" onClick={() => navigateAgenda(-1)}>←</button>
              <strong>{view === 'month' ? monthLabel : view === 'week' ? weekLabel : formatPublicDate(dateKey(selectedDate))}</strong>
              <button type="button" className="button secondary" aria-label="Periodo siguiente" onClick={() => navigateAgenda(1)}>→</button>
              <button type="button" className="button secondary" onClick={() => setSelectedDate(new Date())}>Hoy</button>
            </div>
          ) : null}

          {view === 'month' ? (
            <div className="agenda-month-grid" role="grid" aria-label={`Agenda de ${monthLabel}`}>
              {weekdays.map((weekday) => <div key={weekday} className="agenda-weekday" role="columnheader">{weekday}</div>)}
              {monthDates.map((date) => {
                const eventsForDay = dateEvents(date);
                const isCurrentMonth = date.getMonth() === selectedDate.getMonth();
                return (
                  <div key={dateKey(date)} className={`agenda-day-cell ${isCurrentMonth ? '' : 'is-outside-month'}`} role="gridcell" aria-label={`${date.getDate()} ${new Intl.DateTimeFormat('es-ES', { month: 'long' }).format(date)}`}>
                    <span className="agenda-day-number">{date.getDate()}</span>
                    {eventsForDay.map((event) => (
                      <Link key={event.id} className="agenda-event-link" to={`/actuaciones/${encodeURIComponent(event.id)}`}>{event.title}</Link>
                    ))}
                  </div>
                );
              })}
            </div>
          ) : null}

          {view === 'week' ? (
            <div className="agenda-week-grid">
              {weekDates.map((date, index) => (
                <section key={dateKey(date)} className="agenda-week-day">
                  <h3>{weekdays[index]} <span>{date.getDate()}</span></h3>
                  {dateEvents(date).map((event) => <Link key={event.id} to={`/actuaciones/${encodeURIComponent(event.id)}`}>{event.time ? `${event.time.slice(0, 5)} · ` : ''}{event.title}</Link>)}
                </section>
              ))}
            </div>
          ) : null}

          {view === 'day' ? (
            <div className="agenda-day-view">
              {dateEvents(selectedDate).length ? dateEvents(selectedDate).map((event) => <AgendaEventCard key={event.id} event={event} />) : <p className="empty-state">No hay eventos para este día.</p>}
            </div>
          ) : null}

          {view === 'list' ? (
            filteredEvents.length ? (
              <div className="card-grid two-col">
                {filteredEvents.map((event) => <AgendaEventCard key={event.id} event={event} />)}
              </div>
            ) : <p className="empty-state">No hay eventos para los filtros seleccionados.</p>
          ) : null}

          {view !== 'list' && undatedCount > 0 ? (
            <p className="helper-text">{undatedCount} evento(s) sin fecha concreta; consúltalos en la vista de lista.</p>
          ) : null}
        </>
      )}
    </div>
  );
}

function EventDetailPage() {
  const { eventId } = useParams();
  const { events: eventItems } = usePublicData();
  const event = eventItems.find((item) => item.id === eventId);
  if (!event) return <NotFoundPage />;

  return (
    <div className="container section-page">
      <PageHeader title={event.title} subtitle={`${event.type} · ${event.location || event.venue || 'AM VS'}`} />
      <article className="event-detail">
        <span className={`badge ${event.status}`}>{event.status}</span>
        {event.description ? <p>{event.description}</p> : null}
        <ul className="event-meta">
          <li>Fecha: {event.date ? formatPublicDate(event.date) : event.dateLabel}{event.time ? ` · ${event.time.slice(0, 5)}` : ''}</li>
          {event.venue ? <li>Lugar: {event.venue}</li> : null}
          {event.location ? <li>Localidad: {event.location}</li> : null}
        </ul>
        <section className="event-detail-repertoire">
          <h2>Repertorio de la actuación</h2>
          {event.repertoire?.length ? (
            <ol>
              {event.repertoire.map((item) => (
                <li key={item.id}>
                  <Link to={repertoirePath(item)}>{item.title}</Link>
                  {item.author ? ` · ${item.author}` : ''}
                </li>
              ))}
            </ol>
          ) : <p className="empty-state">El repertorio de esta actuación todavía no se ha publicado.</p>}
        </section>
        <Link to="/actuaciones" className="button secondary">Volver a la agenda</Link>
      </article>
    </div>
  );
}

function NewsMedia({ item }: { item: NewsItem }) {
  if (!item.image) return null;
  if (/\.(mp4|webm)(?:\?|$)/i.test(item.image)) {
    return <video className="news-card-image" controls preload="metadata" src={item.image} aria-label={`Vídeo de ${item.title}`}>Tu navegador no puede reproducir este vídeo.</video>;
  }
  return <img className="news-card-image" src={item.image} alt={item.title} loading="lazy" decoding="async" />;
}

function NewsCard({ item }: { item: NewsItem }) {
  return (
    <article className="feature-card news-card">
      {item.featured ? <span className="card-tag">Destacada · {item.category}</span> : <span className="card-tag">{item.category}</span>}
      <NewsMedia item={item} />
      <p className="news-date">{formatPublicDate(item.date)}</p>
      <h2><Link to={newsPath(item)}>{item.title}</Link></h2>
      <p>{item.summary}</p>
      <Link className="button secondary" to={newsPath(item)}>Leer noticia</Link>
    </article>
  );
}

function NewsPage() {
  const { news: newsItems } = usePublicData();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const categories = useMemo(
    () => [...new Set(newsItems.map((item) => item.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
    [newsItems],
  );
  const filteredNews = useMemo(() => newsItems
    .filter((item) => category === 'all' || item.category === category)
    .filter((item) => {
      const query = search.trim().toLocaleLowerCase('es');
      return !query || [item.title, item.summary, item.content ?? '', item.category].some((value) => value.toLocaleLowerCase('es').includes(query));
    })
    .sort((a, b) => {
      const firstDate = Date.parse(b.date);
      const secondDate = Date.parse(a.date);
      return (Number.isNaN(firstDate) ? 0 : firstDate) - (Number.isNaN(secondDate) ? 0 : secondDate);
    }), [newsItems, category, search]);
  const featuredNews = filteredNews.filter((item) => item.featured);
  const otherNews = filteredNews.filter((item) => !item.featured);

  return (
    <div className="container section-page">
      <PageHeader title="Noticias" subtitle="Actualidad y novedades de la Agrupación Musical Virgen de la Soledad" />
      <div className="news-filters">
        <label>
          Buscar noticias
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Título, contenido o categoría" />
        </label>
        <label>
          Categoría
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="all">Todas las categorías</option>
            {categories.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
      </div>
      {filteredNews.length === 0 ? (
        <div className="empty-state large"><p>{newsItems.length ? 'No hay noticias que coincidan con los filtros.' : 'Todavía no hay noticias publicadas.'}</p></div>
      ) : (
        <>
          {featuredNews.length ? (
            <section className="news-section">
              <h2>Noticias destacadas</h2>
              <div className="card-grid three-col">{featuredNews.map((item) => <NewsCard key={item.id} item={item} />)}</div>
            </section>
          ) : null}
          {otherNews.length ? (
            <section className="news-section">
              <h2>{featuredNews.length ? 'Más noticias' : 'Todas las noticias'}</h2>
              <div className="card-grid three-col">{otherNews.map((item) => <NewsCard key={item.id} item={item} />)}</div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

function NewsDetailPage() {
  const { slug } = useParams();
  const { news: newsItems } = usePublicData();
  const [shareMessage, setShareMessage] = useState('');
  const [shareError, setShareError] = useState('');
  const article = newsItems.find((item) => newsSlug(item) === slug);
  if (!article) return <NotFoundPage />;
  const selectedArticle = article;

  const relatedNews = newsItems
    .filter((item) => item.id !== selectedArticle.id && item.category === selectedArticle.category)
    .slice(0, 3);

  async function shareArticle() {
    setShareMessage('');
    setShareError('');
    try {
      if (navigator.share) {
        await navigator.share({ title: selectedArticle.title, text: selectedArticle.summary, url: window.location.href });
        return;
      }
      if (!navigator.clipboard?.writeText) {
        setShareError('Este navegador no permite compartir o copiar el enlace automáticamente.');
        return;
      }
      await navigator.clipboard.writeText(window.location.href);
      setShareMessage('Enlace copiado al portapapeles.');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setShareError(`No se pudo compartir la noticia: ${error instanceof Error ? error.message : 'error desconocido'}`);
    }
  }

  return (
    <div className="container section-page">
      <PageHeader title={selectedArticle.title} subtitle={`${selectedArticle.category} · ${formatPublicDate(selectedArticle.date)}`} />
      <article className="news-detail">
        <NewsMedia item={selectedArticle} />
        <p className="news-summary">{selectedArticle.summary}</p>
        {selectedArticle.content ? <div className="news-article-content">{selectedArticle.content}</div> : null}
        <div className="news-share">
          <button type="button" className="button secondary" onClick={() => { void shareArticle(); }}>Compartir noticia</button>
          {shareMessage ? <span role="status">{shareMessage}</span> : null}
          {shareError ? <span className="error-text" role="alert">{shareError}</span> : null}
        </div>
      </article>
      {relatedNews.length ? (
        <section className="news-section">
          <h2>Noticias relacionadas</h2>
          <div className="card-grid three-col">{relatedNews.map((item) => <NewsCard key={item.id} item={item} />)}</div>
        </section>
      ) : null}
      <Link to="/noticias" className="button secondary">Volver a noticias</Link>
    </div>
  );
}

function GalleryPage() {
  const { galleryAlbums: albums } = usePublicData();
  const hasGallery = albums.length > 0;

  return (
    <div className="container section-page">
      <PageHeader title="Galería" subtitle="Álbumes, fotografías, vídeos y publicaciones" />
      {!hasGallery ? (
        <div className="empty-state large">
          <p>Estamos preparando nuevas imágenes, álbumes y publicaciones para la galería. El contenido se gestionará desde el panel privado.</p>
        </div>
      ) : (
        <div className="card-grid three-col">
          {albums.map((album) => (
            <article key={album.id} className="gallery-card">
              {album.coverImage
                ? <img className="gallery-cover" src={album.coverImage} alt={`Portada de ${album.title}`} loading="lazy" decoding="async" />
                : <div className="gallery-cover" aria-label={`Imagen de ${album.title}`} />}
              <div className="gallery-body">
                <span className="card-tag">{album.category}</span>
                <h3>{album.title}</h3>
                <p>{album.description}</p>
                {album.items?.length ? (
                  <div className="gallery-items">
                    {album.items.map((item) => (
                      <figure key={item.id}>
                        {item.type === 'video'
                          ? <video className="gallery-item-media" controls src={item.url}>Tu navegador no puede reproducir este vídeo.</video>
                          : <img className="gallery-item-media" src={item.url} alt={item.title || album.title} loading="lazy" decoding="async" />}
                        {item.title ? <figcaption>{item.title}</figcaption> : null}
                      </figure>
                    ))}
                  </div>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function MembersPage() {
  const { members: visibleMembers } = usePublicData();
  const hasMembers = visibleMembers.length > 0;

  return (
    <div className="container section-page">
      <PageHeader title="Componentes" subtitle="Listado de la formación musical" />
      {!hasMembers ? (
        <div className="empty-state large">
          <p>La relación de componentes se completará en el futuro. Por el momento, la web presenta una vista general y deja el listado preparado para su gestión.</p>
        </div>
      ) : (
        <div className="card-grid three-col">
          {visibleMembers.map((member) => (
            <article key={member.id} className="member-card">
              <div className="member-avatar" aria-label={member.name} />
              <h3>{member.name}</h3>
              <p>{member.instrument}</p>
              <small>{member.section}</small>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function SponsorsPage() {
  const { sponsors: activeSponsors } = usePublicData();
  const hasSponsors = activeSponsors.length > 0;

  return (
    <div className="container section-page">
      <PageHeader title="Patrocinadores" subtitle="Colaboradores y apoyos de la agrupación" />
      {!hasSponsors ? (
        <div className="empty-state large">
          <p>Se irán incorporando colaboradores y patrocinadores en el panel de administración. No se muestran datos inventados.</p>
        </div>
      ) : (
        <div className="card-grid two-col">
          {activeSponsors.map((sponsor) => (
            <article key={sponsor.name} className="sponsor-card">
              <h3>{sponsor.name}</h3>
              <p>{sponsor.description}</p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function ContactPage() {
  const { siteSettings: settings } = usePublicData();
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submissionError, setSubmissionError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [formData, setFormData] = useState({
    name: '',
    entity: '',
    email: '',
    phone: '',
    locality: '',
    eventDate: '',
    eventType: '',
    message: '',
  });

  const updateField = (field: keyof typeof formData, value: string) => {
    setFormData((current) => ({ ...current, [field]: value }));
    setIsSubmitted(false);
    setErrors((current) => {
      const remaining = { ...current };
      delete remaining[field];
      return remaining;
    });
  };

  const validate = () => {
    const nextErrors: Record<string, string> = {};
    const email = formData.email.trim();

    if (!formData.name.trim()) nextErrors.name = 'El nombre es obligatorio.';
    if (!formData.entity.trim()) nextErrors.entity = 'La entidad o cofradía es obligatoria.';
    if (email.length > 254 || !/^\S+@\S+\.\S+$/.test(email)) nextErrors.email = 'Introduce un correo válido.';
    if (!formData.phone.trim()) nextErrors.phone = 'El teléfono es obligatorio.';
    if (!formData.locality.trim()) nextErrors.locality = 'La localidad es obligatoria.';
    if (!formData.eventDate) nextErrors.eventDate = 'La fecha aproximada es obligatoria.';
    if (!formData.eventType.trim()) nextErrors.eventType = 'Selecciona el tipo de evento.';
    if (formData.message.trim().length < 10) nextErrors.message = 'El mensaje debe tener al menos 10 caracteres.';
    if (!privacyAccepted) nextErrors.privacy = 'Debes aceptar la información de privacidad para enviar la solicitud.';

    return nextErrors;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;
    const nextErrors = validate();
    setErrors(nextErrors);
    setSubmissionError('');
    setIsSubmitted(false);
    if (Object.keys(nextErrors).length > 0) return;
    if (honeypot.trim()) return;
    if (!supabase) {
      setSubmissionError('No se puede enviar la solicitud porque Supabase no está configurado.');
      return;
    }

    setIsSubmitting(true);
    try {
      const { data: requestId, error: submissionError } = await supabase.rpc('submit_contact_request', {
        p_nombre: formData.name.trim(),
        p_entidad: formData.entity.trim(),
        p_email: formData.email.trim(),
        p_telefono: formData.phone.trim(),
        p_localidad: formData.locality.trim(),
        p_fecha_evento: formData.eventDate,
        p_tipo_evento: formData.eventType.trim(),
        p_mensaje: formData.message.trim(),
        p_privacy_accepted: privacyAccepted,
      });
      if (submissionError) {
        console.error('No se pudo guardar la solicitud de contratación:', submissionError.code);
        setSubmissionError(submissionError.code === 'P0001'
          ? 'Ya se recibió una solicitud reciente desde este correo. Inténtalo más tarde.'
          : submissionError.code === '22023'
            ? 'Revisa los datos obligatorios del formulario e inténtalo de nuevo.'
            : 'No se pudo guardar la solicitud. Inténtalo de nuevo más tarde.');
        return;
      }
      if (!requestId) {
        setSubmissionError('No se confirmó el registro de la solicitud. Inténtalo de nuevo más tarde.');
        return;
      }

      setIsSubmitted(true);
      setFormData({
        name: '',
        entity: '',
        email: '',
        phone: '',
        locality: '',
        eventDate: '',
        eventType: '',
        message: '',
      });
      setPrivacyAccepted(false);
    } catch (error) {
      console.error(
        'Error al enviar la solicitud de contratación:',
        error instanceof Error ? error.name : 'error desconocido',
      );
      setSubmissionError('No se pudo conectar para enviar la solicitud. Comprueba tu conexión e inténtalo de nuevo.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="container section-page contact-layout">
      <div>
        <PageHeader title="Contratación y contacto" subtitle="Solicitudes profesionales para actuaciones y eventos" />
        <div className="info-box">
          <p><strong>Teléfono público:</strong> {settings.publicPhone}</p>
          <p><strong>Local de ensayo:</strong> {settings.rehearsalAddress}</p>
          <p><strong>Ubicación:</strong> {settings.locality}</p>
        </div>
      </div>

      <form className="contact-form" onSubmit={handleSubmit} noValidate>
        <p>La solicitud se enviará de forma privada a la agrupación y podrá consultarla su equipo de Administración en esta web.</p>
        <div className="contact-honeypot" aria-hidden="true">
          <label>
            Deja este campo vacío
            <input
              name="company_website"
              autoComplete="off"
              tabIndex={-1}
              value={honeypot}
              onChange={(event) => setHoneypot(event.target.value)}
            />
          </label>
        </div>
        <div className="field-grid">
          <label>
            Nombre
            <input required maxLength={120} aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'contact-name-error' : undefined} value={formData.name} onChange={(event) => updateField('name', event.target.value)} />
            {errors.name ? <small id="contact-name-error" role="alert">{errors.name}</small> : null}
          </label>
          <label>
            Entidad o cofradía
            <input required maxLength={160} aria-invalid={Boolean(errors.entity)} aria-describedby={errors.entity ? 'contact-entity-error' : undefined} value={formData.entity} onChange={(event) => updateField('entity', event.target.value)} />
            {errors.entity ? <small id="contact-entity-error" role="alert">{errors.entity}</small> : null}
          </label>
          <label>
            Correo electrónico
            <input type="email" required maxLength={254} autoComplete="email" autoCapitalize="none" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'contact-email-error' : undefined} value={formData.email} onChange={(event) => updateField('email', event.target.value)} />
            {errors.email ? <small id="contact-email-error" role="alert">{errors.email}</small> : null}
          </label>
          <label>
            Teléfono
            <input type="tel" required maxLength={40} autoComplete="tel" aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? 'contact-phone-error' : undefined} value={formData.phone} onChange={(event) => updateField('phone', event.target.value)} />
            {errors.phone ? <small id="contact-phone-error" role="alert">{errors.phone}</small> : null}
          </label>
          <label>
            Localidad
            <input required maxLength={120} aria-invalid={Boolean(errors.locality)} aria-describedby={errors.locality ? 'contact-locality-error' : undefined} value={formData.locality} onChange={(event) => updateField('locality', event.target.value)} />
            {errors.locality ? <small id="contact-locality-error" role="alert">{errors.locality}</small> : null}
          </label>
          <label>
            Fecha aproximada
            <input type="date" required aria-invalid={Boolean(errors.eventDate)} aria-describedby={errors.eventDate ? 'contact-event-date-error' : undefined} value={formData.eventDate} onChange={(event) => updateField('eventDate', event.target.value)} />
            {errors.eventDate ? <small id="contact-event-date-error" role="alert">{errors.eventDate}</small> : null}
          </label>
          <label className="full-width">
            Tipo de evento
            <input required maxLength={120} aria-invalid={Boolean(errors.eventType)} aria-describedby={errors.eventType ? 'contact-event-type-error' : undefined} value={formData.eventType} onChange={(event) => updateField('eventType', event.target.value)} />
            {errors.eventType ? <small id="contact-event-type-error" role="alert">{errors.eventType}</small> : null}
          </label>
          <label className="full-width">
            Mensaje
            <textarea required maxLength={5000} aria-invalid={Boolean(errors.message)} aria-describedby={errors.message ? 'contact-message-error' : undefined} value={formData.message} onChange={(event) => updateField('message', event.target.value)} rows={5} />
            {errors.message ? <small id="contact-message-error" role="alert">{errors.message}</small> : null}
          </label>
          <label className="privacy-toggle full-width">
            <input
              type="checkbox"
              required
              checked={privacyAccepted}
              onChange={(event) => {
                setPrivacyAccepted(event.target.checked);
                setErrors((current) => {
                  const remaining = { ...current };
                  delete remaining.privacy;
                  return remaining;
                });
              }}
            />
            <span>He leído la <Link to="/privacidad">Política de privacidad</Link> y autorizo el tratamiento de estos datos para responder a esta solicitud.</span>
          </label>
          {errors.privacy ? <p className="error-text full-width" role="alert">{errors.privacy}</p> : null}
        </div>

        {isSubmitted ? (
          <p className="success-message" role="status">
            Solicitud enviada y guardada. La agrupación podrá revisarla desde el panel de Administración; no se envía un correo automático.
          </p>
        ) : null}
        {submissionError ? <p className="error-text" role="alert">{submissionError} También puedes llamar al <a href={`tel:${settings.publicPhone.replace(/[^\d+]/g, '')}`}>{settings.publicPhone}</a>.</p> : null}

        <button type="submit" className="button primary submit-button" disabled={isSubmitting || !isSupabaseConfigured}>
          {isSubmitting ? 'Enviando…' : 'Enviar solicitud'}
        </button>
        {!isSupabaseConfigured ? <p className="error-text">El envío no está disponible porque falta la configuración de Supabase.</p> : null}
      </form>
    </div>
  );
}

function AdminPage({ onPublished }: { onPublished: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const publicData = usePublicData();
  const [credentials, setCredentials] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [session, setSession] = useState<Awaited<ReturnType<NonNullable<typeof supabase>['auth']['getSession']>>['data']['session']>(null);
  const [profile, setProfile] = useState<{ rol: string; activo: boolean } | null>(null);
  const [isProfileLoading, setIsProfileLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    let isMounted = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setError('');
    });

    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!isMounted) return;
      if (sessionError) setError(sessionError.message);
      setSession(data.session);
      setIsLoading(false);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!supabase || !session) {
      setProfile(null);
      setIsProfileLoading(false);
      return;
    }

    let isMounted = true;
    const authClient = supabase;
    setIsProfileLoading(true);
    authClient.from('profiles').select('rol, activo').eq('id', session.user.id).maybeSingle()
      .then(async ({ data, error: profileError }) => {
        if (!isMounted) return;
        if (profileError) {
          setError(`No se pudo verificar el perfil: ${profileError.message}`);
          setProfile(null);
          setIsProfileLoading(false);
          return;
        } else {
          setProfile(data);
        }
        setIsProfileLoading(false);
        const hasAdminRole = data?.activo === true
          && ['Superadministrador', 'Administrador'].includes(data.rol);
        if (data?.activo !== true) {
          const { error: signOutError } = await authClient.auth.signOut();
          if (signOutError && isMounted) {
            setError(`No se pudo cerrar la sesión sin permisos: ${signOutError.message}`);
            return;
          }
          if (isMounted) navigate('/', { replace: true });
        } else if (!hasAdminRole && isMounted) {
          navigate('/zona-componente', { replace: true });
        }
      });

    return () => {
      isMounted = false;
    };
  }, [session, navigate]);

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    if (isSubmitting) return;
    setIsSubmitting(true);
    setError('');
    try {
      const { error: loginError } = await supabase.auth.signInWithPassword({
        email: credentials.email.trim(),
        password: credentials.password,
      });
      if (loginError) {
        console.error('Inicio de sesión rechazado por Supabase:', loginError.code);
        setError('No se pudo iniciar sesión. Revisa el correo y la contraseña e inténtalo de nuevo.');
      }
    } catch (loginError) {
      console.error(
        'No se pudo completar el inicio de sesión:',
        loginError instanceof Error ? loginError.name : 'error desconocido',
      );
      setError('No se pudo conectar para iniciar sesión. Comprueba tu conexión e inténtalo de nuevo.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (!supabase) return;
    if (isSubmitting) return;
    setIsSubmitting(true);
    setError('');
    try {
      const { error: loginError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}admin` },
      });
      if (loginError) {
        console.error('Inicio con Google rechazado por Supabase:', loginError.code);
        setError('No se pudo iniciar sesión con Google. Inténtalo de nuevo más tarde.');
        setIsSubmitting(false);
      }
    } catch (loginError) {
      console.error(
        'No se pudo completar el inicio de sesión con Google:',
        loginError instanceof Error ? loginError.name : 'error desconocido',
      );
      setError('No se pudo conectar con Google. Comprueba tu conexión e inténtalo de nuevo.');
      setIsSubmitting(false);
    }
  };

  if (!isSupabaseConfigured) {
    return (
      <div className="container section-page admin-login">
        <div className="login-card">
          <h2>Acceso privado</h2>
          <p>Configura las variables públicas de Supabase para iniciar sesión. No hay acceso de demostración local.</p>
        </div>
      </div>
    );
  }

  if (isLoading || (session && isProfileLoading)) {
    return <div className="container section-page"><p role="status">Verificando sesión y permisos…</p></div>;
  }

  if (!session) {
    return (
      <div className="container section-page admin-login">
        <div className="login-card">
          <h2>Acceso privado</h2>
          <p>Inicia sesión con tu cuenta. Según tu rol, accederás al panel o a tu zona privada.</p>
          <form onSubmit={handleLogin}>
            <label>
              Correo electrónico
              <input type="email" autoComplete="email" autoCapitalize="none" maxLength={254} required value={credentials.email} onChange={(event) => setCredentials((current) => ({ ...current, email: event.target.value }))} />
            </label>
            <label>
              Contraseña
              <input type="password" autoComplete="current-password" maxLength={256} required value={credentials.password} onChange={(event) => setCredentials((current) => ({ ...current, password: event.target.value }))} />
            </label>
            {error ? <small className="error-text" role="alert">{error}</small> : null}
            <button type="submit" className="button primary" disabled={isSubmitting}>{isSubmitting ? 'Entrando…' : 'Iniciar sesión'}</button>
          </form>
          <button type="button" className="button secondary auth-provider-button" onClick={handleGoogleLogin} disabled={isSubmitting}>Continuar con Google</button>
          <p className="helper-text">¿Aún no tienes cuenta? <Link to="/registro">Crear cuenta</Link></p>
        </div>
      </div>
    );
  }

  const hasAdminAccess = profile?.activo === true
    && ['Superadministrador', 'Administrador'].includes(profile.rol);

  if (!hasAdminAccess && error) {
    return (
      <div className="container section-page admin-login">
        <div className="login-card">
          <h2>No se pudieron comprobar los permisos</h2>
          <p className="error-text" role="alert">{error}</p>
          <button type="button" className="button secondary" onClick={() => { void supabase?.auth.signOut(); navigate('/', { replace: true }); }}>
            Volver al inicio
          </button>
        </div>
      </div>
    );
  }

  if (!hasAdminAccess) return <div className="container section-page"><p role="status">Abriendo tu zona privada…</p></div>;

  const adminSubpath = location.pathname.replace(/\/+$/, '').replace(/^\/admin\/?/, '');
  const currentPage = adminPageConfigs.find((page) => page.path === adminSubpath);
  if (adminSubpath && !currentPage) return <Navigate to="/admin" replace />;

  const renderAdminPage = () => {
    if (!currentPage) return null;
    switch (currentPage.view) {
      case 'contact-requests':
        return <AdminContactRequests />;
      case 'users':
        return <AdminUserRequests role={profile.rol} />;
      case 'music':
        return <AdminMusicManager repertoire={publicData.repertoire} />;
      case 'pages':
        return <AdminPageManager visibility={publicData.visibility} onPublished={onPublished} />;
      case 'content':
        return (
          <AdminContentEditor
            key={currentPage.sectionFilter}
            userId={session.user.id}
            role={profile.rol}
            onPublished={onPublished}
            sectionFilter={currentPage.sectionFilter}
          />
        );
      case 'rehearsals':
        return <RehearsalManager canManage />;
      case 'notifications':
        return <NotificationCenter userId={session.user.id} />;
      case 'notice':
        return (
          <AdminOperations
            section="notice"
            role={profile.rol}
            maintenanceMode={publicData.maintenanceMode}
            maintenanceMessage={publicData.maintenanceMessage}
            onSettingsUpdated={onPublished}
          />
        );
      case 'activity':
        return (
          <AdminOperations
            section="activity"
            role={profile.rol}
            maintenanceMode={publicData.maintenanceMode}
            maintenanceMessage={publicData.maintenanceMessage}
            onSettingsUpdated={onPublished}
          />
        );
      case 'status':
        return (
          <AdminOperations
            section="status"
            role={profile.rol}
            maintenanceMode={publicData.maintenanceMode}
            maintenanceMessage={publicData.maintenanceMessage}
            onSettingsUpdated={onPublished}
          />
        );
      case 'analytics':
        return (
          <AdminOperations
            section="analytics"
            role={profile.rol}
            maintenanceMode={publicData.maintenanceMode}
            maintenanceMessage={publicData.maintenanceMessage}
            onSettingsUpdated={onPublished}
          />
        );
      case 'maintenance':
        return (
          <AdminOperations
            section="maintenance"
            role={profile.rol}
            maintenanceMode={publicData.maintenanceMode}
            maintenanceMessage={publicData.maintenanceMessage}
            onSettingsUpdated={onPublished}
          />
        );
    }
  };

  const identitySubtitle = `Sesión de ${session.user.email} · ${profile.rol}`;
  const pageTitle = currentPage?.title
    ?? (profile.rol === 'Superadministrador' ? 'Panel de superadministración' : 'Panel de administración');

  return (
    <div className="container section-page admin-panel">
      <div className="admin-panel-heading">
        <PageHeader
          title={pageTitle}
          subtitle={currentPage ? `${identitySubtitle} · ${currentPage.description}` : identitySubtitle}
        />
        {currentPage ? <Link className="button secondary" to="/admin">Volver al panel</Link> : null}
      </div>
      {currentPage?.superadminOnly && profile.rol !== 'Superadministrador' ? (
        <section className="admin-permission-notice" role="alert">
          <h2>Acceso restringido</h2>
          <p>Esta sección solo está disponible para Superadministración.</p>
          <Link className="button secondary" to="/admin">Volver al panel</Link>
        </section>
      ) : currentPage ? renderAdminPage() : <AdminDashboard role={profile.rol} publicData={publicData} />}

      <div className="admin-actions">
        <button type="button" className="button secondary" onClick={() => { void supabase?.auth.signOut(); }}>Cerrar sesión</button>
      </div>
    </div>
  );
}

function SignupPage() {
  const [formData, setFormData] = useState({
    firstName: '',
    surname: '',
    phone: '',
    nickname: '',
    bandRole: '',
    email: '',
    password: '',
    passwordConfirmation: '',
  });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);

  const updateField = (field: keyof typeof formData, value: string) => {
    setFormData((current) => ({ ...current, [field]: value }));
  };

  const handleSignup = async (event: FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;
    setError('');
    setMessage('');
    if (!supabase) {
      setError('Supabase no está configurado.');
      return;
    }
    if (
      !formData.firstName.trim()
      || !formData.surname.trim()
      || !formData.phone.trim()
      || !formData.nickname.trim()
      || !formData.bandRole.trim()
    ) {
      setError('Completa todos los campos obligatorios.');
      return;
    }
    const email = formData.email.trim();
    if (email.length > 254 || !/^\S+@\S+\.\S+$/.test(email)) {
      setError('Introduce un correo electrónico válido.');
      return;
    }
    if (formData.password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (formData.password !== formData.passwordConfirmation) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setIsSubmitting(true);
    try {
      const { data, error: signupError } = await supabase.auth.signUp({
        email: email.toLowerCase(),
        password: formData.password,
        options: {
          emailRedirectTo: `${window.location.origin}${import.meta.env.BASE_URL}admin`,
          data: {
            first_name: formData.firstName.trim(),
            surname: formData.surname.trim(),
            phone: formData.phone.trim(),
            nickname: formData.nickname.trim(),
            band_role: formData.bandRole.trim(),
          },
        },
      });
      if (signupError) {
        console.error('No se pudo completar el registro en Supabase:', signupError.code);
        setError('No se pudo crear la cuenta. Revisa los datos e inténtalo de nuevo más tarde.');
      } else if (data.session) {
        setMessage('Cuenta creada como Visitante. Puedes solicitar acceso como Componente desde tu zona privada.');
      } else {
        setMessage('Cuenta creada como Visitante. Revisa tu correo y confirma la dirección para completar el registro.');
      }
    } catch (signupError) {
      console.error(
        'No se pudo conectar para crear la cuenta:',
        signupError instanceof Error ? signupError.name : 'error desconocido',
      );
      setError('No se pudo conectar para crear la cuenta. Comprueba tu conexión e inténtalo de nuevo.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="container section-page admin-login signup-page">
      <div className="login-card">
        <h2>Crear cuenta</h2>
        <p>El registro crea una cuenta Visitante. Podrás solicitar acceso como Componente y no obtendrás permisos administrativos.</p>
        {!isSupabaseConfigured ? <p className="error-text">Supabase no está configurado. No se puede crear la cuenta.</p> : null}
        <form onSubmit={handleSignup}>
          <div className="field-grid">
            <label>
              Nombre
              <input autoComplete="given-name" maxLength={120} required value={formData.firstName} onChange={(event) => updateField('firstName', event.target.value)} />
            </label>
            <label>
              Apellidos
              <input autoComplete="family-name" maxLength={120} required value={formData.surname} onChange={(event) => updateField('surname', event.target.value)} />
            </label>
            <label>
              Teléfono
              <input type="tel" autoComplete="tel" maxLength={40} required value={formData.phone} onChange={(event) => updateField('phone', event.target.value)} />
            </label>
            <label>
              Apodo
              <input maxLength={80} required value={formData.nickname} onChange={(event) => updateField('nickname', event.target.value)} />
            </label>
            <label className="full-width">
              Cargo o papel en la banda
              <input maxLength={120} required value={formData.bandRole} onChange={(event) => updateField('bandRole', event.target.value)} />
            </label>
            <label className="full-width">
              Correo electrónico
              <input type="email" autoComplete="email" autoCapitalize="none" maxLength={254} required value={formData.email} onChange={(event) => updateField('email', event.target.value)} />
            </label>
            <label>
              Contraseña
              <input type="password" autoComplete="new-password" minLength={8} maxLength={256} required value={formData.password} onChange={(event) => updateField('password', event.target.value)} />
            </label>
            <label>
              Confirmar contraseña
              <input type="password" autoComplete="new-password" minLength={8} maxLength={256} required value={formData.passwordConfirmation} onChange={(event) => updateField('passwordConfirmation', event.target.value)} />
            </label>
            <label className="privacy-toggle full-width">
              <input type="checkbox" required checked={privacyAccepted} onChange={(event) => setPrivacyAccepted(event.target.checked)} />
              <span>He leído la <Link to="/privacidad">Política de privacidad</Link> y solicito la creación de una cuenta.</span>
            </label>
          </div>
          {error ? <p className="error-text" role="alert">{error}</p> : null}
          {message ? <p className="success-message" role="status">{message}</p> : null}
          <button type="submit" className="button primary" disabled={isSubmitting || !isSupabaseConfigured}>{isSubmitting ? 'Creando cuenta…' : 'Registrarme'}</button>
        </form>
        <p className="helper-text">¿Ya tienes cuenta? <Link to="/admin">Inicia sesión</Link></p>
      </div>
    </div>
  );
}

function ComponentAreaPage() {
  const navigate = useNavigate();
  const { repertoire: repertoireItems } = usePublicData();
  const [session, setSession] = useState<Awaited<ReturnType<NonNullable<typeof supabase>['auth']['getSession']>>['data']['session']>(null);
  const [profile, setProfile] = useState<{ rol: string; es_componente: boolean; activo: boolean; nombre: string; apellidos: string } | null>(null);
  const [request, setRequest] = useState<{ estado: 'pendiente' | 'aprobada' | 'rechazada'; motivo: string | null } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    let isMounted = true;
    const authClient = supabase;
    const load = async () => {
      const { data: sessionData } = await authClient.auth.getSession();
      if (!isMounted) return;
      const nextSession = sessionData.session;
      setSession(nextSession);
      if (!nextSession) {
        setIsLoading(false);
        return;
      }

      const [profileResponse, requestResponse] = await Promise.all([
        authClient.from('profiles').select('rol, es_componente, activo, nombre, apellidos').eq('id', nextSession.user.id).maybeSingle(),
        authClient.from('component_requests').select('estado, motivo').eq('user_id', nextSession.user.id).maybeSingle(),
      ]);
      if (!isMounted) return;
      if (profileResponse.error) setError(profileResponse.error.message);
      else setProfile(profileResponse.data);
      if (requestResponse.error) setError(requestResponse.error.message);
      else setRequest(requestResponse.data);
      setIsLoading(false);
    };
    void load();
    return () => { isMounted = false; };
  }, []);

  const requestComponentAccess = async () => {
    if (!supabase) return;
    if (isSubmitting) return;
    setIsSubmitting(true);
    setError('');
    try {
      const { data, error: requestError } = await supabase.rpc('create_component_request', {
        motivo: null,
      });
      if (requestError) {
        console.error('Solicitud de acceso rechazada por Supabase:', requestError.code);
        setError('No se pudo enviar la solicitud. Inténtalo de nuevo más tarde.');
      } else if (data) {
        setRequest({ estado: data.estado, motivo: data.motivo });
      } else {
        setError('No se confirmó el registro de la solicitud. Inténtalo de nuevo más tarde.');
      }
    } catch (requestError) {
      console.error(
        'No se pudo completar la solicitud de acceso:',
        requestError instanceof Error ? requestError.name : 'error desconocido',
      );
      setError('No se pudo conectar para enviar la solicitud. Comprueba tu conexión e inténtalo de nuevo.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isSupabaseConfigured) {
    return <div className="container section-page"><h1>Zona privada</h1><p>Configura Supabase para acceder.</p></div>;
  }
  if (isLoading) return <div className="container section-page"><p role="status">Cargando tu zona privada…</p></div>;
  if (!session) {
    return (
      <div className="container section-page">
        <h1>Zona privada</h1>
        <p>Inicia sesión para consultar tu perfil y solicitar acceso como Componente.</p>
        <Link className="button primary" to="/admin">Iniciar sesión</Link>
      </div>
    );
  }

  return (
    <div className="container section-page">
      <PageHeader
        title="Mi zona"
        subtitle={`${profile?.nombre ?? ''} ${profile?.apellidos ?? ''}`.trim() || session.user.email || 'Cuenta AM VS'}
      />
      <div className="admin-summary">
        <div className="summary-card"><span>Rol actual</span><strong>{profile?.rol ?? 'Visitante'}</strong></div>
        {profile?.es_componente || profile?.rol === 'Componente'
          ? <div className="summary-card"><span>Acceso de componente</span><strong>Activo</strong></div>
          : null}
        {request ? <div className="summary-card"><span>Solicitud componente</span><strong>{request.estado}</strong></div> : null}
      </div>
      {error ? <p className="error-text" role="alert">{error}</p> : null}
      {profile?.rol === 'Visitante' && !profile.es_componente ? (
        <section className="admin-section">
          <h2>Solicitar acceso como Componente</h2>
          {request?.estado === 'pendiente' ? <p>Tu solicitud está pendiente de revisión por la directiva.</p> : null}
          {request?.estado === 'rechazada' ? <p>Tu solicitud fue rechazada. Puedes crear una nueva solicitud.</p> : null}
          {request?.estado !== 'pendiente' ? (
            <button type="button" className="button primary" disabled={isSubmitting} onClick={() => void requestComponentAccess()}>
              {isSubmitting ? 'Enviando…' : 'Solicitar acceso como Componente'}
            </button>
          ) : null}
        </section>
      ) : profile?.rol === 'Componente' || profile?.es_componente ? null : (
        <section className="admin-section">
          <h2>Información privada</h2>
          <p>Tu cuenta tiene un rol administrativo. Puedes acceder al panel desde <Link to="/admin">Administración</Link>.</p>
        </section>
      )}
      {profile && (profile.rol === 'Componente' || profile.es_componente) ? (
        <Suspense fallback={<p role="status">Cargando tus herramientas privadas…</p>}>
          <ComponentMusicArea userId={session.user.id} repertoire={repertoireItems} />
          <RehearsalManager canManage={false} />
          <NotificationCenter userId={session.user.id} />
        </Suspense>
      ) : null}
      <button type="button" className="button secondary" onClick={async () => { await supabase?.auth.signOut(); navigate('/'); }}>Cerrar sesión</button>
    </div>
  );
}

function NotFoundPage() {
  const location = useLocation();

  return (
    <div className="container section-page not-found">
      <span className="eyebrow">AM VS</span>
      <h1>404</h1>
      <h2>No encontramos esta página</h2>
      <p>La dirección <strong>{location.pathname}</strong> no está disponible o ya no existe.</p>
      <div className="not-found-actions">
        <Link to="/" className="button primary">Volver al inicio</Link>
        <Link to="/actuaciones" className="button secondary">Ver la agenda</Link>
      </div>
    </div>
  );
}

function MaintenancePage({ message }: { message: string }) {
  const { siteSettings: settings } = usePublicData();

  return (
    <main className="maintenance-page">
      <img
        src={settings.logoUrl || `${import.meta.env.BASE_URL}escudoAM.png`}
        alt=""
        className="maintenance-logo"
      />
      <span className="eyebrow">{settings.siglas}</span>
      <h1>Mantenimiento temporal</h1>
      <p>{message || 'Estamos realizando tareas de mantenimiento. Volveremos pronto.'}</p>
      <Link to="/admin" className="button secondary">Acceso de administración</Link>
    </main>
  );
}

function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="page-header">
      <span className="eyebrow">AM VS</span>
      <h1>{title}</h1>
      <p>{subtitle}</p>
    </div>
  );
}

export default App;
