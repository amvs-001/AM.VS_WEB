export type PageBlockType = 'heading' | 'paragraph' | 'list' | 'image' | 'link';

type PageBlockBase = {
  id: string;
};

export type PageContentBlock =
  | (PageBlockBase & { type: 'heading'; text: string; level: 2 | 3 })
  | (PageBlockBase & { type: 'paragraph'; text: string })
  | (PageBlockBase & { type: 'list'; items: string[] })
  | (PageBlockBase & { type: 'image'; url: string; alt: string; caption: string })
  | (PageBlockBase & { type: 'link'; label: string; url: string });

type PageContentDocument = {
  format: 'amvs-page-v1';
  blocks: PageContentBlock[];
};

const pageContentFormat = 'amvs-page-v1';

function createBlockId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `block-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function createPageBlock(type: PageBlockType): PageContentBlock {
  const id = createBlockId();
  switch (type) {
    case 'heading':
      return { id, type, text: '', level: 2 };
    case 'paragraph':
      return { id, type, text: '' };
    case 'list':
      return { id, type, items: [] };
    case 'image':
      return { id, type, url: '', alt: '', caption: '' };
    case 'link':
      return { id, type, label: '', url: '' };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeBlock(value: unknown, index: number): PageContentBlock | null {
  if (!isRecord(value) || typeof value.type !== 'string') return null;
  const id = typeof value.id === 'string' && value.id ? value.id : `page-block-${index}`;

  if (value.type === 'heading' && typeof value.text === 'string') {
    return { id, type: 'heading', text: value.text, level: value.level === 3 ? 3 : 2 };
  }
  if (value.type === 'paragraph' && typeof value.text === 'string') {
    return { id, type: 'paragraph', text: value.text };
  }
  if (value.type === 'list' && Array.isArray(value.items) && value.items.every((item) => typeof item === 'string')) {
    return { id, type: 'list', items: value.items };
  }
  if (value.type === 'image' && typeof value.url === 'string' && typeof value.alt === 'string') {
    return {
      id,
      type: 'image',
      url: value.url,
      alt: value.alt,
      caption: typeof value.caption === 'string' ? value.caption : '',
    };
  }
  if (value.type === 'link' && typeof value.label === 'string' && typeof value.url === 'string') {
    return { id, type: 'link', label: value.label, url: value.url };
  }
  return null;
}

export function parsePageContent(content: string): PageContentBlock[] {
  try {
    const parsed: unknown = JSON.parse(content);
    if (isRecord(parsed) && parsed.format === pageContentFormat && Array.isArray(parsed.blocks)) {
      const blocks = parsed.blocks.map(normalizeBlock);
      if (blocks.every((block): block is PageContentBlock => block !== null)) return blocks;
    }
  } catch {
    // Existing custom pages store plain text rather than a structured document.
  }

  return content.trim() ? [{ id: 'legacy-content', type: 'paragraph', text: content }] : [];
}

export function serializePageContent(blocks: PageContentBlock[]): string {
  const document: PageContentDocument = { format: pageContentFormat, blocks };
  return JSON.stringify(document);
}

export function isSafePageUrl(value: string, allowContact = false): boolean {
  const url = value.trim();
  if (!url || url.startsWith('//') || url.startsWith('/\\')) return false;
  if (url.startsWith('/') || url.startsWith('#')) return true;

  try {
    const protocol = new URL(url).protocol;
    return protocol === 'https:' || (allowContact && (protocol === 'mailto:' || protocol === 'tel:'));
  } catch {
    return false;
  }
}
