export type UserRole = 'Visitante' | 'Componente' | 'Administrador' | 'Superadministrador';

export type SocialLink = {
  label: string;
  url: string;
};

export type SiteSettings = {
  name: string;
  siglas: string;
  locality: string;
  foundationYear: number;
  currentDirector: string;
  values: string[];
  rehearsalAddress: string;
  publicPhone: string;
  isIndependent: boolean;
  homeIntro: string;
  history: string;
  logoUrl?: string;
};

export type SiteVisibility = {
  history: boolean;
  repertoire: boolean;
  repertoireMarches: boolean;
  events: boolean;
  gallery: boolean;
  members: boolean;
  sponsors: boolean;
  contact: boolean;
};

export type CustomPageItem = {
  id: string;
  title: string;
  slug: string;
  subtitle: string;
  content: string;
  visible: boolean;
};

export type EventStatus = 'celebrada' | 'proxima' | 'cancelada';

export type EventItem = {
  id: string;
  title: string;
  description: string;
  location: string;
  venue?: string;
  type: string;
  status: EventStatus;
  dateLabel: string;
  date?: string;
  time?: string;
  repertoire?: RepertoireItem[];
};

export type RepertoireItem = {
  id: string;
  title: string;
  author: string;
  category: string;
  year?: number;
  description?: string;
  audioUrl?: string;
  videoUrl?: string;
  imageUrl?: string;
};

export type NewsItem = {
  id: string;
  title: string;
  slug?: string;
  category: string;
  summary: string;
  content?: string;
  date: string;
  status: 'borrador' | 'publicada';
  featured?: boolean;
  image?: string;
};

export type GalleryAlbum = {
  id: string;
  title: string;
  description: string;
  category: 'Semana Santa' | 'Sábado de Gloria' | 'Certámenes' | 'Conciertos' | 'Ensayos' | 'Eventos especiales';
  date: string;
  coverImage?: string;
  items?: GalleryMediaItem[];
};

export type GalleryMediaItem = {
  id: string;
  title: string;
  description: string;
  url: string;
  type: 'image' | 'video';
};

export type MemberItem = {
  id: string;
  name: string;
  instrument: string;
  section: string;
  role?: string;
  photo?: string;
  visible: boolean;
};

export type SponsorItem = {
  id: string;
  name: string;
  description?: string;
  logo?: string;
  website?: string;
  active: boolean;
};

export type TimelineItem = {
  id: string;
  year: string;
  title: string;
  description: string;
  date?: string;
};

export type ContactRequest = {
  name: string;
  entity: string;
  email: string;
  phone: string;
  locality: string;
  eventDate: string;
  eventType: string;
  message: string;
};
