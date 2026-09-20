import React, { useMemo } from 'react';

/**
 * A deliberately small markdown renderer for project write-ups.
 *
 * Supports what a write-up actually needs — headings, paragraphs, bullet and
 * numbered lists, images with captions, fenced code, rules, and inline
 * bold/italic/code/links. Anything else is passed through as plain text, which
 * keeps the output predictable and the bundle free of a markdown dependency.
 *
 * (The notes Notepad window renders markdown verbatim instead — that one is
 * meant to look like a .txt file.)
 */

interface MarkdownProps {
  source: string;
  /** Turns a markdown image reference into a real URL. */
  resolveImage: (src: string) => string;
}

const IMAGE_LINE_RE = /^\s*!\[([^\]]*)\]\(([^)\s]+)\)\s*$/;
const HEADING_RE = /^(#{1,4})\s+(.*)$/;
const BULLET_RE = /^\s*[-*+]\s+(.*)$/;
const NUMBERED_RE = /^\s*\d+[.)]\s+(.*)$/;
const RULE_RE = /^\s*([-*_])\1{2,}\s*$/;
const FENCE_RE = /^\s*```/;

// One pass for every inline form, so nesting can't produce overlapping matches.
const INLINE_RE =
  /\*\*([^*]+)\*\*|__([^_]+)__|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*([^*]+)\*|(https?:\/\/[^\s<>)]+)/g;

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  INLINE_RE.lastIndex = 0;
  while ((match = INLINE_RE.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const key = `${keyPrefix}-${match.index}`;
    const [, bold, boldAlt, code, linkText, linkHref, italic, bareUrl] = match;

    if (bold ?? boldAlt) nodes.push(<strong key={key}>{bold ?? boldAlt}</strong>);
    else if (code) nodes.push(<code key={key} className="md-code">{code}</code>);
    else if (linkText) {
      nodes.push(
        <a key={key} href={linkHref} target="_blank" rel="noopener noreferrer">
          {linkText}
        </a>,
      );
    } else if (italic) nodes.push(<em key={key}>{italic}</em>);
    else if (bareUrl) {
      nodes.push(
        <a key={key} href={bareUrl} target="_blank" rel="noopener noreferrer">
          {bareUrl}
        </a>,
      );
    }

    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));

  return nodes;
}

export const Markdown: React.FC<MarkdownProps> = ({ source, resolveImage }) => {
  const blocks = useMemo(() => {
    // Strip HTML comments so notes-to-self never reach the page.
    const lines = source.replace(/<!--[\s\S]*?-->/g, '').split('\n');
    const out: React.ReactNode[] = [];

    let paragraph: string[] = [];
    let list: { ordered: boolean; items: string[] } | null = null;

    const flushParagraph = () => {
      if (paragraph.length === 0) return;
      const text = paragraph.join(' ');
      out.push(<p key={`p-${out.length}`}>{renderInline(text, `p${out.length}`)}</p>);
      paragraph = [];
    };

    const flushList = () => {
      if (!list) return;
      const { ordered, items } = list;
      const children = items.map((item, i) => <li key={i}>{renderInline(item, `li${out.length}-${i}`)}</li>);
      out.push(ordered ? <ol key={`l-${out.length}`}>{children}</ol> : <ul key={`l-${out.length}`}>{children}</ul>);
      list = null;
    };

    const flushAll = () => { flushParagraph(); flushList(); };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      if (FENCE_RE.test(line)) {
        flushAll();
        const code: string[] = [];
        i++;
        while (i < lines.length && !FENCE_RE.test(lines[i])) code.push(lines[i++]);
        out.push(
          <pre key={`code-${out.length}`} className="md-pre">
            <code>{code.join('\n')}</code>
          </pre>,
        );
        continue;
      }

      const image = IMAGE_LINE_RE.exec(line);
      if (image) {
        flushAll();
        out.push(
          <figure key={`fig-${out.length}`} className="md-figure">
            <img src={resolveImage(image[2])} alt={image[1]} loading="lazy" />
            {image[1] && <figcaption>{image[1]}</figcaption>}
          </figure>,
        );
        continue;
      }

      const heading = HEADING_RE.exec(line);
      if (heading) {
        flushAll();
        const level = Math.min(4, heading[1].length);
        const Tag = `h${level + 2}` as 'h3' | 'h4' | 'h5' | 'h6';
        out.push(
          <Tag key={`h-${out.length}`} className={`md-h md-h${level}`}>
            {renderInline(heading[2], `h${out.length}`)}
          </Tag>,
        );
        continue;
      }

      if (RULE_RE.test(line)) {
        flushAll();
        out.push(<hr key={`hr-${out.length}`} className="md-hr" />);
        continue;
      }

      const bullet = BULLET_RE.exec(line);
      const numbered = NUMBERED_RE.exec(line);
      if (bullet || numbered) {
        flushParagraph();
        const ordered = !!numbered;
        if (!list || list.ordered !== ordered) {
          flushList();
          list = { ordered, items: [] };
        }
        list.items.push((bullet ?? numbered)![1]);
        continue;
      }

      if (line.trim() === '') {
        flushAll();
        continue;
      }

      flushList();
      paragraph.push(line.trim());
    }

    flushAll();
    return out;
  }, [source, resolveImage]);

  return <div className="md-prose">{blocks}</div>;
};
