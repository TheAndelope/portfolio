import React, { useCallback, useState } from 'react';
import { XPWindow } from './XPWindow';
import { XPMenuBar, MenuSpec } from './XPMenuBar';
import { copyPermalink } from '../utils/permalink';
import { Markdown } from './Markdown';
import { NoteFile, formatLongDate, resolveNoteAsset } from '../utils/notesFs';

interface WordPadWindowProps {
  file: NoteFile;
  onClose: () => void;
  onFocus?: () => void;
  zIndex?: number;
  offset?: number;
}

/**
 * The reader for `.md` posts, which the Explorer shows as `.doc`.
 *
 * Same chrome as Notepad (shared menu bar, status bar) but the body is rendered
 * prose rather than verbatim text — which is the whole reason a second window
 * type exists.
 */
export const WordPadWindow: React.FC<WordPadWindowProps> = ({
  file,
  onClose,
  onFocus,
  zIndex,
  offset = 0,
}) => {
  const [showStatusBar, setShowStatusBar] = useState(true);
  const [showSource, setShowSource] = useState(false);

  // Markdown memoises on [source, resolveImage], so an inline arrow here would
  // bust the memo on every render.
  const resolveImage = useCallback(
    (src: string) => resolveNoteAsset(src, file.dir),
    [file.dir],
  );

  const content = file.content ?? '';

  const menus: MenuSpec = {
    File: [
      { label: 'Copy Link', onSelect: () => void copyPermalink(file.urlPath) },
      { label: 'Exit', separatorBefore: true, onSelect: onClose },
    ],
    Edit: [
      {
        label: 'Select All',
        onSelect: () => {
          const node = document.querySelector(`[data-wordpad="${file.path}"] .wordpad-page`);
          if (!node) return;
          const range = document.createRange();
          range.selectNodeContents(node);
          const selection = window.getSelection();
          selection?.removeAllRanges();
          selection?.addRange(range);
        },
      },
    ],
    View: [
      { label: 'Status Bar', checked: showStatusBar, onSelect: () => setShowStatusBar(s => !s) },
      { label: 'Markup', checked: showSource, onSelect: () => setShowSource(s => !s) },
    ],
    Help: [
      {
        label: 'About WordPad',
        onSelect: () =>
          window.alert(
            `${file.name}\n\nA post from andyduong.dev.\nSource: ${file.srcPath}\nWritten: ${formatLongDate(file.created)}\nUpdated: ${formatLongDate(file.updated)}`,
          ),
      },
    ],
  };

  const statusBar = showStatusBar ? (
    <div className="xp-status-bar">
      <span className="xp-status-cell" style={{ flex: 1 }}>
        {`written ${formatLongDate(file.created)}`}
      </span>
      {file.updated && file.updated !== file.created && (
        <span className="xp-status-cell">{`updated ${formatLongDate(file.updated)}`}</span>
      )}
      <span className="xp-status-cell">For Help, press F1</span>
    </div>
  ) : undefined;

  return (
    <div style={{ display: 'contents' }} data-wordpad={file.path}>
      <XPWindow
        title={`${file.name} - WordPad`}
        icon="wordpad.ico"
        onClose={onClose}
        onMouseDown={onFocus}
        resizable
        className="xp-flex-window wordpad-window"
        toolbar={<XPMenuBar menus={menus} />}
        footer={statusBar}
        contentStyle={{ padding: 0, flex: 1, minHeight: 0, overflow: 'auto', background: '#808080' }}
        style={{
          position: 'fixed',
          top: `calc(11vh + ${offset}px)`,
          left: `calc(50vw - 330px + ${offset}px)`,
          width: 'min(700px, 94vw)',
          height: 'min(560px, 80vh)',
          zIndex,
        }}
      >
        {/* The grey surround + white page is WordPad's print-layout view. */}
        <div className="wordpad-page">
          {showSource ? (
            <pre className="wordpad-source">{content}</pre>
          ) : (
            <Markdown source={content} resolveImage={resolveImage} />
          )}
        </div>
      </XPWindow>
    </div>
  );
};
