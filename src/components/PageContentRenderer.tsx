import { Link } from 'react-router-dom';
import type { PageContentBlock } from '../lib/customPageContent';
import { isSafePageUrl } from '../lib/customPageContent';

export default function PageContentRenderer({
  blocks,
  interactiveLinks = true,
}: {
  blocks: PageContentBlock[];
  interactiveLinks?: boolean;
}) {
  return (
    <div className="custom-page-content">
      {blocks.map((block) => {
        switch (block.type) {
          case 'heading':
            return block.level === 2
              ? <h2 key={block.id}>{block.text}</h2>
              : <h3 key={block.id}>{block.text}</h3>;
          case 'paragraph':
            return <p className="custom-page-paragraph" key={block.id}>{block.text}</p>;
          case 'list': {
            const items = block.items.filter((item) => item.trim());
            return items.length ? (
              <ul key={block.id}>
                {items.map((item, index) => <li key={`${block.id}-${index}`}>{item}</li>)}
              </ul>
            ) : null;
          }
          case 'image':
            return isSafePageUrl(block.url) ? (
              <figure key={block.id} className="custom-page-image">
                <img src={block.url} alt={block.alt} loading="lazy" decoding="async" />
                {block.caption ? <figcaption>{block.caption}</figcaption> : null}
              </figure>
            ) : null;
          case 'link':
            if (!block.label.trim() || !isSafePageUrl(block.url, true)) return null;
            if (!interactiveLinks) {
              return <p key={block.id}><span className="button primary custom-page-link">{block.label}</span></p>;
            }
            return block.url.startsWith('/') || block.url.startsWith('#')
              ? <p key={block.id}><Link className="button primary custom-page-link" to={block.url}>{block.label}</Link></p>
              : (
                <p key={block.id}>
                  <a
                    className="button primary custom-page-link"
                    href={block.url}
                    target={block.url.startsWith('https://') ? '_blank' : undefined}
                    rel={block.url.startsWith('https://') ? 'noreferrer' : undefined}
                  >
                    {block.label}
                  </a>
                </p>
              );
        }
      })}
    </div>
  );
}
