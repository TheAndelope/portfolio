import { useEffect } from 'react';
import { SITE_DESCRIPTION, SITE_NAME, SITE_ORIGIN } from '../config/site';

function setMeta(selector: string, attribute: string, value: string): void {
  let tag = document.head.querySelector<HTMLMetaElement>(selector);
  if (!tag) {
    tag = document.createElement('meta');
    const [, name, key] = /\[(\w+)="([^"]+)"\]/.exec(selector) ?? [];
    if (name && key) tag.setAttribute(name, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute(attribute, value);
}

function setCanonical(href: string): void {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.appendChild(link);
  }
  link.href = href;
}

/**
 * Keeps the tab title and meta tags in step during client-side navigation.
 *
 * Purely cosmetic for humans: crawlers never run this, which is why the build
 * also emits a static HTML file per post (see plugins/prerender-notes.ts).
 */
export function useDocumentMeta(
  title: string | null,
  description: string | null,
  urlPath: string,
): void {
  useEffect(() => {
    const resolvedTitle = title ? `${title} — ${SITE_NAME}` : SITE_NAME;
    const resolvedDescription = description || SITE_DESCRIPTION;
    const canonical = `${SITE_ORIGIN}${urlPath}`;

    document.title = resolvedTitle;
    setMeta('meta[name="description"]', 'content', resolvedDescription);
    setMeta('meta[property="og:title"]', 'content', resolvedTitle);
    setMeta('meta[property="og:description"]', 'content', resolvedDescription);
    setMeta('meta[property="og:url"]', 'content', canonical);
    setCanonical(canonical);
  }, [title, description, urlPath]);
}
