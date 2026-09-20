import React, { useEffect, useMemo, useState } from 'react';
import { XPWindow } from './XPWindow';
import {
  FolderIcon,
  TextFileIcon,
  DocFileIcon,
  ImageFileIcon,
  UpIcon,
  BackIcon,
} from './FileIcons';
import {
  NoteFile,
  NoteNode,
  NOTES_ROOT,
  SortColumn,
  SortSpec,
  describeNodeType,
  findFolder,
  formatDateTime,
  formatSize,
} from '../utils/notesFs';

interface FileExplorerWindowProps {
  onClose: () => void;
  onFocus?: () => void;
  onOpenFile: (file: NoteFile) => void;
  /** Display path to show, e.g. "notes/writing". Driven by the URL. */
  path: string;
  /** Fired when the user navigates to a different folder. */
  onPathChange: (path: string) => void;
  zIndex?: number;
}

type ViewMode = 'details' | 'icons';

/** "notes/writing" -> "C:\notes\writing" */
const toDosPath = (path: string) => `C:${path.split('/').map(seg => `\\${seg}`).join('')}`;

const NodeIcon: React.FC<{ node: NoteNode; size?: number }> = ({ node, size = 32 }) => {
  if (node.kind === 'folder') return <FolderIcon size={size} />;
  switch (node.app) {
    case 'imageviewer': return <ImageFileIcon size={size} />;
    case 'wordpad': return <DocFileIcon size={size} />;
    case 'notepad': return <TextFileIcon size={size} />;
  }
};

const describe = (node: NoteNode): string => {
  if (node.kind === 'folder') {
    const count = node.children.length;
    return `File Folder — ${count} item${count === 1 ? '' : 's'}`;
  }
  return describeNodeType(node);
};

const COLUMNS: { id: SortColumn; label: string; className: string }[] = [
  { id: 'name', label: 'Name', className: 'col-name' },
  { id: 'size', label: 'Size', className: 'col-size' },
  { id: 'type', label: 'Type', className: 'col-type' },
  { id: 'updated', label: 'Date Modified', className: 'col-date' },
];

/**
 * Sorts a folder's children for the Details view.
 *
 * `null` means "curated order" — the order the `NN-` filename prefixes encode,
 * which is what the tree is already built in. Clicking a column header opts out
 * of that; All Posts opts out by default via its `defaultSort`.
 */
function sortChildren(children: NoteNode[], sort: SortSpec | null): NoteNode[] {
  if (!sort) return children;
  const sign = sort.dir === 'asc' ? 1 : -1;

  return [...children].sort((a, b) => {
    // Folders stay above files regardless of sort, exactly like Explorer.
    if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;

    let result = 0;
    switch (sort.column) {
      case 'name':
        result = a.name.localeCompare(b.name);
        break;
      case 'size':
        result = (a.kind === 'file' ? a.sizeBytes : 0) - (b.kind === 'file' ? b.sizeBytes : 0);
        break;
      case 'type':
        result = describeNodeType(a).localeCompare(describeNodeType(b));
        break;
      case 'created':
      case 'updated': {
        const left = a.kind === 'file' ? a[sort.column] ?? 0 : 0;
        const right = b.kind === 'file' ? b[sort.column] ?? 0 : 0;
        result = left - right;
        break;
      }
    }
    return (result || a.name.localeCompare(b.name)) * sign;
  });
}

export const FileExplorerWindow: React.FC<FileExplorerWindowProps> = ({
  onClose,
  onFocus,
  onOpenFile,
  path,
  onPathChange,
  zIndex,
}) => {
  // Explorer's own Back/Forward stack. Deliberately separate from browser
  // history — folder moves only `replace` the URL, so the two can't desync.
  // Kept as one object so the stack and cursor can never be updated out of step.
  const [nav, setNav] = useState<{ stack: string[]; cursor: number }>({ stack: [path], cursor: 0 });
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode>('details');
  const [sort, setSort] = useState<SortSpec | null>(null);

  const folder = useMemo(() => findFolder(path), [path]);

  // The path is owned by the URL, so it can also change from a deep link or
  // browser Back — push those onto the local stack too.
  useEffect(() => {
    setNav(prev =>
      prev.stack[prev.cursor] === path
        ? prev
        : { stack: [...prev.stack.slice(0, prev.cursor + 1), path], cursor: prev.cursor + 1 },
    );
    setSelected(null);
    // Each folder starts in its own default ordering.
    setSort(folder?.defaultSort ?? null);
  }, [path, folder]);

  const children = useMemo(() => sortChildren(folder?.children ?? [], sort), [folder, sort]);
  const selectedNode = children.find(child => child.path === selected) ?? null;

  const goTo = (next: string) => onPathChange(next);

  const canGoBack = nav.cursor > 0;
  const canGoForward = nav.cursor < nav.stack.length - 1;
  const parentPath = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : null;

  const open = (node: NoteNode) => {
    if (node.kind === 'folder') goTo(node.path);
    else onOpenFile(node);
  };

  const stepHistory = (delta: number) => {
    const next = nav.cursor + delta;
    if (next < 0 || next >= nav.stack.length) return;
    setNav({ stack: nav.stack, cursor: next });
    onPathChange(nav.stack[next]);
  };

  const toggleSort = (column: SortColumn) => {
    setSort(prev => {
      if (prev?.column !== column) {
        // Dates are far more useful newest-first on the first click.
        return { column, dir: column === 'updated' || column === 'created' ? 'desc' : 'asc' };
      }
      return prev.dir === 'asc' ? { column, dir: 'desc' } : null; // third click = curated
    });
  };

  const navButton = (
    label: string,
    icon: React.ReactNode,
    enabled: boolean,
    onClick: () => void,
  ) => (
    <button
      type="button"
      className="xp-toolbar-btn"
      disabled={!enabled}
      onClick={onClick}
      style={enabled ? undefined : { opacity: 0.4, cursor: 'default' }}
    >
      {icon} {label}
    </button>
  );

  const toolbar = (
    <>
      <div className="xp-toolbar">
        {navButton('Back', <BackIcon />, canGoBack, () => stepHistory(-1))}
        {navButton('Forward', <BackIcon flipped />, canGoForward, () => stepHistory(1))}
        <div className="xp-toolbar-sep" />
        {navButton('Up', <UpIcon />, !!parentPath, () => parentPath && goTo(parentPath))}
        <div className="xp-toolbar-sep" />
        <button
          type="button"
          className="xp-toolbar-btn"
          onClick={() => setView(v => (v === 'details' ? 'icons' : 'details'))}
        >
          {view === 'details' ? '▦ Icons' : '☰ Details'}
        </button>
      </div>
      <div className="xp-address-bar">
        <span className="xp-address-label">Address</span>
        <div className="xp-address-field">
          <FolderIcon size={16} />
          <span>{toDosPath(path)}</span>
        </div>
      </div>
    </>
  );

  const statusBar = (
    <div className="xp-status-bar">
      <span className="xp-status-cell" style={{ flex: 1 }}>
        {selectedNode
          ? `${selectedNode.name} — ${describe(selectedNode)}`
          : `${children.length} object${children.length === 1 ? '' : 's'}`}
      </span>
      <span className="xp-status-cell">double-click to open</span>
    </div>
  );

  const itemProps = (node: NoteNode, className: string) => ({
    key: node.path,
    type: 'button' as const,
    className: `${className}${selected === node.path ? ` ${className}-selected` : ''}`,
    onClick: (event: React.MouseEvent) => { event.stopPropagation(); setSelected(node.path); },
    onDoubleClick: (event: React.MouseEvent) => { event.stopPropagation(); open(node); },
    onKeyDown: (event: React.KeyboardEvent) => {
      // Buttons fire onClick for Enter, which only selects — so open here.
      if (event.key === 'Enter') { event.preventDefault(); open(node); }
    },
  });

  return (
    <XPWindow
      title={path === NOTES_ROOT ? 'notes' : path.split('/').pop() ?? 'notes'}
      icon="notes.ico"
      onClose={onClose}
      onMouseDown={onFocus}
      resizable
      className="xp-flex-window"
      toolbar={toolbar}
      footer={statusBar}
      contentStyle={{ padding: 0, display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}
      style={{
        position: 'fixed',
        top: '12vh',
        left: 'calc(50vw - 360px)',
        width: 'min(740px, 94vw)',
        height: 'min(480px, 76vh)',
        zIndex,
      }}
    >
      {/* Left task pane — the blue XP sidebar */}
      <div className="xp-task-pane">
        <div className="xp-task-group">
          <div className="xp-task-group-title">File and Folder Tasks</div>
          <div className="xp-task-group-body">
            {parentPath ? (
              <button type="button" className="xp-task-link" onClick={() => goTo(parentPath)}>
                Go to the parent folder
              </button>
            ) : (
              <span className="xp-task-note">You are at the top of the notes folder.</span>
            )}
            {selectedNode?.kind === 'file' && (
              <button type="button" className="xp-task-link" onClick={() => open(selectedNode)}>
                Open this {selectedNode.app === 'imageviewer' ? 'picture' : 'document'}
              </button>
            )}
          </div>
        </div>

        <div className="xp-task-group">
          <div className="xp-task-group-title">Details</div>
          <div className="xp-task-group-body">
            {selectedNode ? (
              <>
                <div className="xp-task-detail-name">{selectedNode.name}</div>
                <div className="xp-task-note">{describe(selectedNode)}</div>
                {selectedNode.kind === 'file' && selectedNode.app !== 'imageviewer' && (
                  <>
                    <div className="xp-task-note">Size: {formatSize(selectedNode.sizeBytes)}</div>
                    <div className="xp-task-note">
                      Written: {formatDateTime(selectedNode.created)}
                    </div>
                    <div className="xp-task-note">
                      Modified: {formatDateTime(selectedNode.updated)}
                    </div>
                  </>
                )}
              </>
            ) : (
              <>
                <div className="xp-task-detail-name">{path.split('/').pop()}</div>
                <div className="xp-task-note">File Folder</div>
                {folder?.virtual && (
                  <div className="xp-task-note">Every post, newest first.</div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <div className="xp-explorer-view" onClick={() => setSelected(null)}>
        {children.length === 0 ? (
          <div className="xp-task-note" style={{ padding: 12 }}>This folder is empty.</div>
        ) : view === 'icons' ? (
          <div className="xp-explorer-grid">
            {children.map(node => (
              <button {...itemProps(node, 'xp-explorer-item')}>
                <NodeIcon node={node} />
                <span className="xp-explorer-item-label">{node.name}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="xp-details">
            <div className="xp-details-head">
              {COLUMNS.map(column => (
                <button
                  key={column.id}
                  type="button"
                  className={`xp-details-th ${column.className}`}
                  onClick={event => { event.stopPropagation(); toggleSort(column.id); }}
                >
                  {column.label}
                  {sort?.column === column.id && (
                    <span className="xp-details-sort">{sort.dir === 'asc' ? '▲' : '▼'}</span>
                  )}
                </button>
              ))}
            </div>
            <div className="xp-details-body">
              {children.map(node => (
                <button {...itemProps(node, 'xp-details-row')}>
                  <span className="xp-details-cell col-name">
                    <NodeIcon node={node} size={16} />
                    <span className="xp-details-name">{node.name}</span>
                  </span>
                  <span className="xp-details-cell col-size">
                    {node.kind === 'file' ? formatSize(node.sizeBytes) : ''}
                  </span>
                  <span className="xp-details-cell col-type">{describeNodeType(node)}</span>
                  <span className="xp-details-cell col-date">
                    {node.kind === 'file' ? formatDateTime(node.updated) : ''}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </XPWindow>
  );
};
