import React, { useMemo, useState } from 'react';
import { XPWindow } from './XPWindow';
import { XPMenuBar, MenuSpec } from './XPMenuBar';
import { copyPermalink } from '../utils/permalink';
import { NoteFile, formatLongDate, resolveNoteAsset } from '../utils/notesFs';

interface NotepadWindowProps {
  file: NoteFile;
  onClose: () => void;
  onFocus?: () => void;
  zIndex?: number;
  /** Stagger so several open notes don't stack perfectly on top of each other */
  offset?: number;
}

const INLINE_LINK_RE = /\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>)]+)/g;
const IMAGE_LINE_RE = /^\s*!\[([^\]]*)\]\(([^)\s]+)\)\s*$/;

/**
 * Notepad shows plain text, so the content is rendered essentially verbatim.
 * The two exceptions — images and links — are the bits that would be useless
 * as raw syntax, so they're promoted to real elements. Everything else stays
 * literal, which is what keeps this looking like Notepad and not a blog.
 *
 * (Posts that want real formatting are `.md` files and open in WordPad.)
 */
function renderInline(line: string, key: React.Key): React.ReactNode {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  INLINE_LINK_RE.lastIndex = 0;
  while ((match = INLINE_LINK_RE.exec(line)) !== null) {
    if (match.index > lastIndex) parts.push(line.slice(lastIndex, match.index));
    const label = match[1] ?? match[3];
    const href = match[2] ?? match[3];
    parts.push(
      <a
        key={`${key}-${match.index}`}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="notepad-link"
      >
        {label}
      </a>,
    );
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < line.length) parts.push(line.slice(lastIndex));

  return parts.length > 0 ? parts : line;
}

const NotepadBody: React.FC<{ file: NoteFile; wrap: boolean }> = ({ file, wrap }) => {
  const lines = useMemo(() => (file.content ?? '').split('\n'), [file.content]);

  return (
    <div
      className="notepad-text"
      style={{ whiteSpace: wrap ? 'pre-wrap' : 'pre', overflowX: wrap ? 'hidden' : 'auto' }}
    >
      {lines.map((line, index) => {
        const image = IMAGE_LINE_RE.exec(line);
        if (image) {
          return (
            <figure key={index} className="notepad-figure">
              <img src={resolveNoteAsset(image[2], file.dir)} alt={image[1]} />
              {image[1] && <figcaption>{image[1]}</figcaption>}
            </figure>
          );
        }
        // A blank line still needs to occupy a row.
        return <div key={index}>{line === '' ? ' ' : renderInline(line, index)}</div>;
      })}
    </div>
  );
};

export const NotepadWindow: React.FC<NotepadWindowProps> = ({
  file,
  onClose,
  onFocus,
  zIndex,
  offset = 0,
}) => {
  const [wrap, setWrap] = useState(true);
  const [showStatusBar, setShowStatusBar] = useState(true);

  const content = file.content ?? '';
  const lineCount = content.split('\n').length;

  const menus: MenuSpec = {
    File: [
      { label: 'Copy Link', onSelect: () => void copyPermalink(file.urlPath) },
      { label: 'Exit', separatorBefore: true, onSelect: onClose },
    ],
    Edit: [
      {
        label: 'Select All',
        onSelect: () => {
          const node = document.querySelector(`[data-notepad="${file.path}"] .notepad-text`);
          if (!node) return;
          const range = document.createRange();
          range.selectNodeContents(node);
          const selection = window.getSelection();
          selection?.removeAllRanges();
          selection?.addRange(range);
        },
      },
    ],
    Format: [{ label: 'Word Wrap', checked: wrap, onSelect: () => setWrap(w => !w) }],
    View: [{ label: 'Status Bar', checked: showStatusBar, onSelect: () => setShowStatusBar(s => !s) }],
    Help: [
      {
        label: 'About Notepad',
        onSelect: () =>
          window.alert(
            `${file.name}\n\nA note from andyduong.dev.\nSource: ${file.srcPath}\nWritten: ${formatLongDate(file.created)}`,
          ),
      },
    ],
  };

  const statusBar = showStatusBar ? (
    <div className="xp-status-bar">
      <span className="xp-status-cell" style={{ flex: 1 }}>
        {`written ${formatLongDate(file.created)}`}
      </span>
      <span className="xp-status-cell">{lineCount} lines</span>
      <span className="xp-status-cell">{content.length} chars</span>
    </div>
  ) : undefined;

  return (
    // display:contents keeps this helper out of the page's flex layout while
    // still giving the Edit > Select All handler something to scope to.
    <div style={{ display: 'contents' }} data-notepad={file.path}>
      <XPWindow
        title={`${file.name} - Notepad`}
        icon="notes.ico"
        onClose={onClose}
        onMouseDown={onFocus}
        resizable
        className="xp-flex-window notepad-window"
        toolbar={<XPMenuBar menus={menus} />}
        footer={statusBar}
        contentStyle={{ padding: 0, flex: 1, minHeight: 0, overflow: 'auto', background: '#ffffff' }}
        style={{
          position: 'fixed',
          top: `calc(14vh + ${offset}px)`,
          left: `calc(50vw - 280px + ${offset}px)`,
          width: 'min(600px, 94vw)',
          height: 'min(480px, 74vh)',
          zIndex,
        }}
      >
        <NotepadBody file={file} wrap={wrap} />
      </XPWindow>
    </div>
  );
};
