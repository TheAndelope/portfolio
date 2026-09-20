import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Window } from 'react-windows-xp';
import { Project } from '../types';
import { projectCategories } from '../data/projects';
import { useWindowBounds } from '../hooks/useWindowBounds';

const ALL_TAB = 'all';

interface ProjectsWindowProps {
  projects: Project[];
  onClose: () => void;
  closeRequest?: number;
  onFocus?: () => void;
  zIndex?: number;
  onProjectClick?: (project: Project) => void;
}

const RESIZE_HANDLES: { dir: string; style: React.CSSProperties }[] = [
  { dir: 'n',  style: { top: -3, left: 8, right: 8, height: 6, cursor: 'n-resize' } },
  { dir: 'ne', style: { top: -3, right: -3, width: 8, height: 8, cursor: 'ne-resize' } },
  { dir: 'e',  style: { top: 8, right: -3, bottom: 8, width: 6, cursor: 'e-resize' } },
  { dir: 'se', style: { bottom: -3, right: -3, width: 8, height: 8, cursor: 'se-resize' } },
  { dir: 's',  style: { bottom: -3, left: 8, right: 8, height: 6, cursor: 's-resize' } },
  { dir: 'sw', style: { bottom: -3, left: -3, width: 8, height: 8, cursor: 'sw-resize' } },
  { dir: 'w',  style: { top: 8, left: -3, bottom: 8, width: 6, cursor: 'w-resize' } },
  { dir: 'nw', style: { top: -3, left: -3, width: 8, height: 8, cursor: 'nw-resize' } },
];

const ProjectTile: React.FC<{ project: Project; onClick: () => void }> = ({ project, onClick }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!project.video || !wrapperRef.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      const video = videoRef.current;
      if (!video) return;
      if (entry.isIntersecting) {
        if (!video.src) video.src = project.video!;
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    }, { threshold: 0.1 });
    observer.observe(wrapperRef.current);
    return () => observer.disconnect();
  }, [project.video]);

  return (
    <div
      ref={wrapperRef}
      onClick={onClick}
      style={{
        position: 'relative',
        background: '#000',
        border: '2px solid #919b9c',
        boxShadow: 'inset -1px -1px #0a0a0a, inset 1px 1px #fff, inset -2px -2px grey, inset 2px 2px #dfdfdf',
        overflow: 'hidden',
        aspectRatio: '16 / 9',
        cursor: 'pointer',
      }}
    >
      {project.video ? (
        <video
          ref={videoRef}
          preload="none"
          muted
          loop
          playsInline
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : project.image ? (
        <img
          src={project.image}
          alt={project.title}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        <div
          style={{
            width: '100%',
            height: '100%',
            background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <span style={{ fontSize: 28, opacity: 0.3, color: '#fff' }}>▶</span>
        </div>
      )}

      {/* Title overlay — bottom-left */}
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          padding: '28px 9px 7px',
          background: 'linear-gradient(transparent, rgba(0,0,0,0.78))',
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            fontSize: 15,
            fontWeight: 700,
            color: '#fff',
            textShadow: '0 1px 3px rgba(0,0,0,0.9)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {project.title}
        </div>
        <div
          style={{
            fontSize: 12,
            color: 'rgba(255,255,255,0.6)',
            marginTop: 2,
            fontStyle: 'italic',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {project.tagline}
        </div>
        {project.technologies && project.technologies.length > 0 && (
          <div
            style={{
              fontSize: 11,
              color: 'rgba(255,255,255,0.7)',
              marginTop: 2,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {project.technologies.slice(0, 3).join(' · ')}
          </div>
        )}
      </div>

      {/* Link badge — top-right */}
      {project.link && (
        <a
          href={project.link}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            position: 'absolute',
            top: 5,
            right: 5,
            fontSize: 10,
            color: '#fff',
            background: 'rgba(0,0,0,0.55)',
            padding: '2px 5px',
            textDecoration: 'none',
            border: '1px solid rgba(255,255,255,0.25)',
          }}
          onClick={e => e.stopPropagation()}
        >
          ↗ view
        </a>
      )}
    </div>
  );
};

export const ProjectsWindow: React.FC<ProjectsWindowProps> = ({ projects, onClose, closeRequest, onFocus, zIndex, onProjectClick }) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [isMaximized, setIsMaximized] = useState(false);

  // Category tabs. Media is preloaded before this window mounts (see
  // withBusyCursor in Portfolio.tsx), so there's no in-window loading state.
  const [activeCategory, setActiveCategory] = useState<string>(ALL_TAB);

  const tabs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const project of projects) {
      for (const id of project.categories ?? []) {
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
    return [
      { id: ALL_TAB, label: ALL_TAB, count: projects.length },
      // Only surface categories that actually have something in them.
      ...projectCategories
        .filter(category => (counts.get(category.id) ?? 0) > 0)
        .map(category => ({ ...category, count: counts.get(category.id) ?? 0 })),
    ];
  }, [projects]);

  const visibleProjects = useMemo(
    () => activeCategory === ALL_TAB
      ? projects
      : projects.filter(project => project.categories?.includes(activeCategory)),
    [projects, activeCategory],
  );

  const { bounds, isDragging, startResize } = useWindowBounds(
    wrapperRef as React.RefObject<HTMLElement | null>,
    !isMaximized,
  );

  // Open animation
  const [isAnimatingIn, setIsAnimatingIn] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setIsAnimatingIn(false), 220);
    return () => clearTimeout(t);
  }, []);

  // Close animation: play out before firing onClose
  const [isClosing, setIsClosing] = useState(false);
  const handleClose = useCallback(() => {
    setIsClosing(true);
    setTimeout(() => onClose(), 170);
  }, [onClose]);

  // External close trigger (keyboard X, etc.)
  useEffect(() => {
    if (closeRequest) handleClose();
  }, [closeRequest, handleClose]);

  const animStyle: React.CSSProperties = isClosing
    ? { animation: 'windowClose 0.17s ease-in forwards' }
    : isAnimatingIn
    ? { animation: 'windowOpen 0.22s ease-out forwards' }
    : {};

  const posStyle: React.CSSProperties = isMaximized
    ? { position: 'fixed', inset: 0 }
    : bounds
    ? { position: 'fixed', left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height }
    : { position: 'fixed', inset: 24 };

  return (
    <div
      ref={wrapperRef}
      onMouseDownCapture={() => onFocus?.()}
      className={[(bounds || isMaximized) ? 'xp-resizable-active' : '', 'window-has-icon', 'projects-window'].join(' ').trim()}
      style={{
        ...posStyle,
        zIndex: zIndex ?? 60,
        cursor: isDragging ? 'grabbing' : 'default',
        '--title-icon': "url('/icons/projects.ico')",
        ...animStyle,
      } as React.CSSProperties}
    >
      <Window
        title="my projects"
        showClose
        showMaximize
        onClose={handleClose}
        onMaximize={() => setIsMaximized(m => !m)}
        style={{ width: '100%', height: '100%', boxSizing: 'border-box' }}
      >
        <div className="xp-tabs" role="tablist" aria-label="project categories">
          {tabs.map(tab => (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={activeCategory === tab.id}
              className={`xp-tab${activeCategory === tab.id ? ' xp-tab-active' : ''}`}
              onClick={() => setActiveCategory(tab.id)}
            >
              {tab.label}
              <span className="xp-tab-count">{tab.count}</span>
            </button>
          ))}
        </div>

        <div
          className="project-tile-scroll"
          style={{ flex: 1, minHeight: 0, overflowY: 'auto', boxSizing: 'border-box', position: 'relative' }}
        >
          {visibleProjects.length === 0 ? (
            <div style={{ padding: 24, fontSize: 13, color: '#666', textAlign: 'center' }}>
              nothing here yet.
            </div>
          ) : (
            <div className="project-tile-grid">
              {visibleProjects.map(project => (
                <ProjectTile
                  key={project.title}
                  project={project}
                  onClick={() => onProjectClick?.(project)}
                />
              ))}
            </div>
          )}
        </div>
      </Window>

      {!isMaximized && RESIZE_HANDLES.map(({ dir, style: handleStyle }) => (
        <div
          key={dir}
          style={{
            position: 'absolute',
            zIndex: 1,
            background: 'transparent',
            ...handleStyle,
          }}
          onMouseDown={e => startResize(e, dir)}
        />
      ))}

    </div>
  );
};
