import React from 'react';
import { XPWindow } from './XPWindow';
import { NoteFile } from '../utils/notesFs';

interface ImageViewerWindowProps {
  file: NoteFile;
  onClose: () => void;
  onFocus?: () => void;
  zIndex?: number;
  offset?: number;
}

/** Stand-in for Windows Picture and Fax Viewer — just fits the image to the window. */
export const ImageViewerWindow: React.FC<ImageViewerWindowProps> = ({
  file,
  onClose,
  onFocus,
  zIndex,
  offset = 0,
}) => (
  <XPWindow
    title={`${file.name} - Preview`}
    icon="photo.ico"
    onClose={onClose}
    onMouseDown={onFocus}
    resizable
    className="xp-flex-window"
    footer={
      <div className="xp-status-bar">
        <span className="xp-status-cell" style={{ flex: 1 }}>{file.name}</span>
        <a className="xp-status-cell" href={file.url} target="_blank" rel="noopener noreferrer">
          open full size
        </a>
      </div>
    }
    contentStyle={{
      padding: 8,
      flex: 1,
      minHeight: 0,
      overflow: 'auto',
      background: '#5a5a5a',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    }}
    style={{
      position: 'fixed',
      top: `calc(16vh + ${offset}px)`,
      left: `calc(50vw - 260px + ${offset}px)`,
      width: 'min(560px, 94vw)',
      height: 'min(440px, 72vh)',
      zIndex,
    }}
  >
    <img
      src={file.url}
      alt={file.name}
      style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block' }}
    />
  </XPWindow>
);
