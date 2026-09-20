import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Project } from '../../types';
import { portfolioData } from '../../data/portfolio';
import { projectsData } from '../../data/projects';
import { imagesData, ImageMeta } from '../../data/images';
import { ProfileCard } from '../../components/ProfileCard';
import { FloatingImageCard } from '../../components/FloatingImageCard';
import { MenuButton } from '../../components/MenuButton';
import { ProjectsWindow } from '../../components/ProjectsWindow';
import { ProjectModal } from '../../components/ProjectModal';
import { XPWindow } from '../../components/XPWindow';
import { FileExplorerWindow } from '../../components/FileExplorerWindow';
import { NotepadWindow } from '../../components/NotepadWindow';
import { ImageViewerWindow } from '../../components/ImageViewerWindow';
import { VisitorStatsPanel } from '../../components/VisitorStats';
import { SiteFooter } from '../../components/SiteFooter';
import { PrivacyWindow } from '../../components/PrivacyWindow';
import { WordPadWindow } from '../../components/WordPadWindow';
import {
  NoteFile,
  NOTES_ROOT,
  allNoteImageUrls,
  findByUrlPath,
  findFolder,
} from '../../utils/notesFs';
import { projectUrlPath } from '../../utils/noteMeta';
import { slugify } from '../../utils/assetMap';
import { preloadMedia, withBusyCursor } from '../../utils/preload';
import { projectDocImageUrls } from '../../utils/projectDocs';
import { useDocumentMeta } from '../../hooks/useDocumentMeta';
import '../../styles/globals.css';
import '../../styles/components.css';

/** Per-window size overrides for the simple menu sub-windows. */
const SUB_WINDOW_SIZES: Record<string, { width: string; maxHeight: string }> = {
  stats: { width: 'clamp(300px, 46vw, 560px)', maxHeight: 'clamp(240px, 70vh, 600px)' },
};
const DEFAULT_SUB_WINDOW_SIZE = { width: 'clamp(280px, 38vw, 440px)', maxHeight: 'clamp(180px, 50vh, 400px)' };

const Toolbar: React.FC<{ onMinesweeper: () => void; onShuffle: () => void }> = ({ onShuffle //onMinesweeper
  }) => (
  <div className="xp-toolbar">
    <a className="xp-toolbar-btn" href="mailto:hi@andyduong.dev">
      <span>✉</span> email
    </a>
    <div className="xp-toolbar-sep" />
    <a className="xp-toolbar-btn" href="https://github.com/theandelope" target="_blank" rel="noopener noreferrer">
      <img src="/images/github.png" alt="GitHub" style={{ width: 14, height: 14, verticalAlign: 'middle' }} /> github
    </a>
    <div className="xp-toolbar-sep" />
    <a className="xp-toolbar-btn" href="https://www.linkedin.com/in/andy--duong/" target="_blank" rel="noopener noreferrer">
      <span style={{ fontWeight: 700, fontSize: 11, color: '#0a66c2' }}>in</span> linkedin
    </a>
    <div className="xp-toolbar-sep" />
    <button className="xp-toolbar-btn" onClick={onShuffle}>
      <span>🔀</span> shuffle
    </button>
  </div>
);

const Portfolio: React.FC = () => {
  const [subWindows, setSubWindows] = useState<{ id: string; offset: number }[]>([]);
  const windowCountRef = useRef(0);
  const [hoveredItem, setHoveredItem] = useState<string | null>(null);
  const [projects] = useState<Project[]>(projectsData.projects);
  const [randomImages, setRandomImages] = useState<ImageMeta[]>([]);
  const [visibleFloatingCards, setVisibleFloatingCards] = useState<number[]>([]);
  const [mainWindowVisible, setMainWindowVisible] = useState(true);
  const [projectsWindowOpen, setProjectsWindowOpen] = useState(false);
  const [projectsCloseReq, setProjectsCloseReq] = useState(0);
  const [openProjects, setOpenProjects] = useState<Project[]>([]);
  const [projectCloseReqs, setProjectCloseReqs] = useState<Record<string, number>>({});
  const [notesOpen, setNotesOpen] = useState(false);
  const [openNotes, setOpenNotes] = useState<NoteFile[]>([]);
  const [explorerPath, setExplorerPath] = useState<string>(NOTES_ROOT);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  // Media only needs warming once per session. 'warming' guards against a
  // second click while the first preload is still running.
  const projectsWarmedRef = useRef<'cold' | 'warming' | 'warm'>('cold');
  const notesWarmedRef = useRef<'cold' | 'warming' | 'warm'>('cold');
  const warmedDocsRef = useRef(new Set<string>());
  const warmingDocsRef = useRef(new Set<string>());

  // ── URL <-> window-state sync ──────────────────────────────────────────────
  // Both effects gate on syncedUrlRef, and the state->URL effect writes it
  // synchronously before navigating, so the URL->state effect short-circuits
  // when that location lands. That single shared ref is the whole
  // loop-avoidance story — no flags, no timers. It must be a ref: state would
  // schedule another render and reopen the race.
  const location = useLocation();
  const routerNavigate = useNavigate();
  const syncedUrlRef = useRef<string | null>(null);
  const hydratedRef = useRef(false);
  /** How the next URL write should affect browser history. */
  const navIntentRef = useRef<'push' | 'replace'>('replace');

  const showProject = (project: Project) => {
    setOpenProjects(prev => {
      const without = prev.filter(p => p.title !== project.title);
      return [...without, project];
    });
    bringToFront(`project-${project.title}`);
    setProjectCloseReqs(prev => ({ ...prev, [project.title]: 0 }));
  };

  /**
   * Same deal as the projects grid: warm the write-up's images behind the busy
   * cursor so the window opens complete instead of popping images in.
   */
  const openProject = async (project: Project) => {
    const images = projectDocImageUrls(project);
    if (images.length > 0 && !warmedDocsRef.current.has(project.title)) {
      if (warmingDocsRef.current.has(project.title)) return;
      warmingDocsRef.current.add(project.title);
      await withBusyCursor(() => preloadMedia({ images }));
      warmingDocsRef.current.delete(project.title);
      warmedDocsRef.current.add(project.title);
    }
    showProject(project);
  };

  const closeProject = (project: Project) => {
    setOpenProjects(prev => prev.filter(p => p.title !== project.title));
    setGlobalZOrder(prev => prev.filter(id => id !== `project-${project.title}`));
  };

  const focusProject = (project: Project) => {
    setOpenProjects(prev => {
      const without = prev.filter(p => p.title !== project.title);
      return [...without, project];
    });
    bringToFront(`project-${project.title}`);
  };

  const openNoteFile = (file: NoteFile, options?: { push?: boolean }) => {
    if (options?.push !== false) navIntentRef.current = 'push';
    setOpenNotes(prev => (prev.some(f => f.path === file.path) ? prev : [...prev, file]));
    bringToFront(`note-${file.path}`);
  };

  const closeNoteFile = (file: NoteFile) => {
    // Closing a window is NOT navigation, so this deliberately never touches
    // browser history. Effect 2 will replace the URL from whatever windows are
    // left, which is the Explorer at its current folder.
    //
    // This used to call navigate(-1) to keep the Back button lively, and that
    // was wrong: the previous history entry records where things were when it
    // was written, not where they are now. Move the Explorer after opening a
    // document and that entry is already stale, so closing the document yanked
    // the Explorer back to the old folder. No desktop behaves that way — the
    // URL follows the windows, never the reverse.
    setOpenNotes(prev => prev.filter(f => f.path !== file.path));
    setGlobalZOrder(prev => prev.filter(id => id !== `note-${file.path}`));
  };

  const closeNotesWindow = useCallback(() => {
    // Push so Back reopens the explorer, mirroring how opening it pushed.
    navIntentRef.current = 'push';
    setNotesOpen(false);
    setGlobalZOrder(prev => prev.filter(w => w !== 'notes'));
  }, []);

  const closePrivacyWindow = useCallback(() => {
    setPrivacyOpen(false);
    setGlobalZOrder(prev => prev.filter(w => w !== 'privacy'));
  }, []);

  const closeProjectsWindow = useCallback(() => {
    setProjectsWindowOpen(false);
    setProjectsCloseReq(0);
    setGlobalZOrder(prev => prev.filter(w => w !== 'projects'));
  }, []);

  const [minesweeperOpen, setMinesweeperOpen] = useState(false);

  // Unified global z-order for all windows
  const [globalZOrder, setGlobalZOrder] = useState<string[]>([
    'floating-0',
    'floating-1',
    'floating-2',
    'floating-3',
    'floating-4',
    'profile',
    'main',
  ]);

  const bringToFront = (id: string) =>
    setGlobalZOrder(prev => [...prev.filter(w => w !== id), id]);

  const getZ = (id: string) => 10 + globalZOrder.indexOf(id);

  const openSubWindow = (id: string) => {
    if (subWindows.some(w => w.id === id)) {
      bringToFront(id);
      return;
    }
    const offset = (windowCountRef.current % 6) * 24;
    windowCountRef.current++;
    setSubWindows(prev => [...prev, { id, offset }]);
    setGlobalZOrder(prev => [...prev.filter(w => w !== id), id]);
  };

  const closeSubWindow = (id: string) => {
    setSubWindows(prev => prev.filter(w => w.id !== id));
    setGlobalZOrder(prev => prev.filter(w => w !== id));
  };

  const requestCloseProject = (project: Project) => {
    setProjectCloseReqs(prev => ({ ...prev, [project.title]: (prev[project.title] ?? 0) + 1 }));
  };

  // Find and close the topmost window using globalZOrder as source of truth
  const closeTopmostWindow = (includingMain = false) => {
    const isMobile = window.innerWidth <= 768;
    for (let i = globalZOrder.length - 1; i >= 0; i--) {
      const id = globalZOrder[i];
      if (id.startsWith('project-')) {
        const title = id.slice('project-'.length);
        const project = openProjects.find(p => p.title === title);
        if (project) { requestCloseProject(project); return; }
      } else if (id.startsWith('note-')) {
        const path = id.slice('note-'.length);
        const note = openNotes.find(f => f.path === path);
        if (note) { closeNoteFile(note); return; }
      } else if (id === 'projects' && projectsWindowOpen) {
        setProjectsCloseReq(r => r + 1); return;
      } else if (id === 'notes' && notesOpen) {
        closeNotesWindow(); return;
      } else if (id === 'privacy' && privacyOpen) {
        closePrivacyWindow(); return;
      } else if (subWindows.some(w => w.id === id)) {
        closeSubWindow(id); return;
      } else if (id === 'main' && includingMain && !isMobile) {
        setMainWindowVisible(false); return;
      }
    }
  };

  const handleCloseActiveWindow = () => closeTopmostWindow(true);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'x' || e.key === 'X') closeTopmostWindow(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [globalZOrder, subWindows, projectsWindowOpen, openProjects, notesOpen, openNotes, privacyOpen]);

  useEffect(() => {
    const shuffled = [...imagesData].sort(() => Math.random() - 0.5);
    const picked = shuffled.slice(0, Math.min(5, shuffled.length));
    setRandomImages(picked);
    setVisibleFloatingCards(picked.map((_, i) => i));
  }, []);

  const handleShuffle = () => {
    const shuffled = [...imagesData].sort(() => Math.random() - 0.5);
    const picked = shuffled.slice(0, Math.min(5, shuffled.length));
    setRandomImages(picked);
    setVisibleFloatingCards(picked.map((_, i) => i));
  };

  const handleCloseFloatingCard = (index: number) => {
    setVisibleFloatingCards(prev => prev.filter(i => i !== index));
    setGlobalZOrder(prev => prev.filter(id => id !== `floating-${index}`));
  };

  /**
   * Opening a media-heavy window shows the OS busy cursor and waits for the
   * assets to warm up, then opens an already-populated window — no in-window
   * loading screen.
   */
  const openProjectsWindow = async (options?: { warm?: boolean }) => {
    if (projectsWindowOpen) { bringToFront('projects'); return; }
    if (options?.warm === false) {
      navIntentRef.current = 'push';
      setProjectsWindowOpen(true);
      setGlobalZOrder(prev => [...prev.filter(w => w !== 'projects'), 'projects']);
      return;
    }
    if (projectsWarmedRef.current === 'warming') return;
    if (projectsWarmedRef.current === 'cold') {
      projectsWarmedRef.current = 'warming';
      await withBusyCursor(() =>
        preloadMedia({
          videos: projects.map(p => p.video).filter((src): src is string => !!src),
          images: projects.map(p => p.image).filter((src): src is string => !!src),
        }),
      );
      projectsWarmedRef.current = 'warm';
    }
    setProjectsWindowOpen(true);
    setGlobalZOrder(prev => [...prev.filter(w => w !== 'projects'), 'projects']);
  };

  /**
   * `warm: false` is used when hydrating from a URL — a wait cursor during the
   * first paint of a shared link reads as a broken page. It also means we never
   * take the early-return path, which is what used to make deep links silently
   * fail to open the window under StrictMode's double-invoked effects.
   */
  const openNotesWindow = async (options?: { warm?: boolean }) => {
    if (notesOpen) { bringToFront('notes'); return; }
    if ((options?.warm ?? true) && notesWarmedRef.current === 'cold') {
      notesWarmedRef.current = 'warming';
      await withBusyCursor(() => preloadMedia({ images: allNoteImageUrls() }));
      notesWarmedRef.current = 'warm';
    }
    navIntentRef.current = 'push';
    setNotesOpen(true);
    setGlobalZOrder(prev => [...prev.filter(w => w !== 'notes'), 'notes']);
  };

  /**
   * The URL reflects the topmost *addressable* window. globalZOrder already
   * tracks exactly that, so notes and projects need no separate machinery.
   * Returns null when nothing addressable is open.
   */
  const urlForState = useCallback((): string | null => {
    for (let i = globalZOrder.length - 1; i >= 0; i--) {
      const id = globalZOrder[i];
      if (id.startsWith('note-')) {
        const file = openNotes.find(f => `note-${f.path}` === id);
        // Always the file's own canonical URL — never the explorer's current
        // folder plus the slug, which would be wrong inside "All Posts".
        if (file) return file.urlPath;
      } else if (id.startsWith('project-')) {
        const project = openProjects.find(p => `project-${p.title}` === id);
        if (project) return projectUrlPath(project.title);
      } else if (id === 'notes' && notesOpen) {
        return findFolder(explorerPath)?.urlPath ?? '/notes';
      } else if (id === 'projects' && projectsWindowOpen) {
        return '/projects';
      }
    }
    return null;
  }, [globalZOrder, openNotes, openProjects, notesOpen, projectsWindowOpen, explorerPath]);

  // ── Effect 1: URL -> window state ──────────────────────────────────────────
  // Additive only: it opens and focuses, never closes. The URL has one slot but
  // several windows can be open, so closing is driven by the UI, not the path.
  useEffect(() => {
    const pathname = location.pathname;
    if (pathname === syncedUrlRef.current) return;
    syncedUrlRef.current = pathname;

    const isHydration = !hydratedRef.current;
    hydratedRef.current = true;
    const warm = !isHydration;

    const notesMatch = findByUrlPath(pathname);
    if (notesMatch) {
      setExplorerPath(notesMatch.folder.path);
      void openNotesWindow({ warm });
      if (notesMatch.file) openNoteFile(notesMatch.file, { push: false });
      return;
    }

    const projectSlug = /^\/projects\/([^/]+)\/?$/.exec(pathname)?.[1];
    if (projectSlug) {
      const project = projects.find(p => slugify(p.title) === projectSlug.toLowerCase());
      if (project) {
        void openProjectsWindow({ warm });
        if (warm) void openProject(project);
        else showProject(project);
        return;
      }
    }
    if (/^\/projects\/?$/.test(pathname)) void openProjectsWindow({ warm });
    // Only the path drives this; the handlers it calls are stable enough in
    // practice and re-running on every render would fight effect 2.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // ── Effect 2: window state -> URL ──────────────────────────────────────────
  useEffect(() => {
    const desired = urlForState();
    const current = location.pathname;
    // Nothing addressable is open. Only rewrite to "/" if we're leaving an
    // addressable path, so unrelated URLs (e.g. /Home) are left alone.
    const target = desired ?? (/^\/(notes|projects)(\/|$)/.test(current) ? '/' : null);
    if (target === null || target === syncedUrlRef.current || target === current) return;

    const intent = navIntentRef.current;
    navIntentRef.current = 'replace';
    // Written before navigating so effect 1 short-circuits when this lands.
    syncedUrlRef.current = target;
    routerNavigate(target, { replace: intent === 'replace' });
  }, [urlForState, location.pathname, routerNavigate]);

  const topNote = useMemo(() => {
    for (let i = globalZOrder.length - 1; i >= 0; i--) {
      const file = openNotes.find(f => `note-${f.path}` === globalZOrder[i]);
      if (file) return file;
    }
    return null;
  }, [globalZOrder, openNotes]);

  useDocumentMeta(topNote?.title ?? null, topNote?.description ?? null, location.pathname);

  const handleMenuClick = (id: string) => {
    if (id === 'projects') {
      void openProjectsWindow();
    } else if (id === 'notes') {
      void openNotesWindow();
    } else {
      openSubWindow(id);
    }
  };

  const getWindowContent = (menuId: string) => {
    if (menuId === 'stats') return <VisitorStatsPanel />;

    const item = portfolioData.menuItems.find(m => m.id === menuId);
    if (!item) return null;

    const body = Array.isArray(item.content) ? (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {item.content.map((line, index) => (
          <div key={index} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
            <span style={{ color: '#0000ff' }}>▸</span>
            <span style={{ flex: 1, fontSize: 14 }}>{line}</span>
          </div>
        ))}
      </div>
    ) : (
      <p style={{ fontSize: 14, lineHeight: 1.6 }}>{item.content}</p>
    );

    return (
      <>
        {menuId === 'cool things' ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <a href="https://aaronye.dev/" target="_blank" rel="noopener noreferrer">
              <img src="/aaron.gif" alt="Aaron Ye" style={{ display: 'block', imageRendering: 'pixelated' }} />
            </a>
          </div>
        ) : body}
        {menuId === 'contact' && (
          <div style={{ marginTop: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a href="/resume.pdf" target="_blank" rel="noopener noreferrer">
              <button>Download Resume</button>
            </a>
            <button onClick={() => { closeSubWindow('contact'); setProjectsWindowOpen(true); }}>
              View Projects
            </button>
          </div>
        )}
      </>
    );
  };

  const floatingCards = [
    { top: '10vh',    right: 'clamp(10px, 4vw, 150px)', width: 'clamp(200px, 20vw, 320px)', animation: 'float 6s ease-in-out infinite' },
    { top: '20vh',    left:  'clamp(10px, 3vw, 8vw)',   width: 'clamp(180px, 18vw, 280px)', animation: 'float2 7s ease-in-out infinite',   delay: '1s' },
    { bottom: '8vh',  right: 'clamp(10px, 8vw, 25vw)',  width: 'clamp(220px, 22vw, 360px)', animation: 'float3 5.5s ease-in-out infinite',  delay: '0.5s' },
    { bottom: '25vh', right: 'clamp(10px, 2vw, 12vw)',  width: 'clamp(190px, 19vw, 300px)', animation: 'float 6.5s ease-in-out infinite',   delay: '1.5s' },
    { bottom: '18vh', left:  'clamp(10px, 4vw, 18vw)',  width: 'clamp(200px, 20vw, 320px)', animation: 'float2 6.8s ease-in-out infinite',  delay: '0.8s' },
  ] as const;


  return (
    <div
      className="grid-bg"
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Profile card — pinned top-left */}
      <ProfileCard
        zIndex={getZ('profile')}
        onFocus={() => bringToFront('profile')}
      />

      {/* Decorative blurs */}
      <div style={{ position: 'absolute', top: 80, left: 80, width: 256, height: 256, background: 'rgba(217,119,6,0.2)', borderRadius: '50%', filter: 'blur(48px)', animation: 'float 6s ease-in-out infinite' }} />
      <div style={{ position: 'absolute', bottom: 80, right: 80, width: 384, height: 384, background: 'rgba(120,113,108,0.2)', borderRadius: '50%', filter: 'blur(48px)', animation: 'float 6s ease-in-out infinite', animationDelay: '2s' }} />

      {/* Floating image windows */}
      {randomImages.length > 0 && floatingCards.map((card, idx) =>
        visibleFloatingCards.includes(idx) ? (
          <FloatingImageCard
            key={idx}
            src={randomImages[idx].src}
            title={randomImages[idx].title}
            caption={randomImages[idx].caption}
            onClose={() => handleCloseFloatingCard(idx)}
            onFocus={() => bringToFront(`floating-${idx}`)}
            style={{
              position: 'fixed',
              top: (card as any).top,
              bottom: (card as any).bottom,
              left: (card as any).left,
              right: (card as any).right,
              width: card.width,
              zIndex: getZ(`floating-${idx}`),
              animation: card.animation,
              animationDelay: (card as any).delay,
              animationFillMode: 'backwards',
            }}
          />
        ) : null
      )}

      {/* Main portfolio window */}
      {mainWindowVisible && (
        <XPWindow
          title={`portfolio`}
          onClose={handleCloseActiveWindow}
          onMouseDown={() => bringToFront('main')}
          skipOpenAnimation
          scrollable
          resizable
          icon="portfolio.ico"
          toolbar={<Toolbar onMinesweeper={() => { setMinesweeperOpen(true); bringToFront('minesweeper'); }} onShuffle={handleShuffle} />}
          className="main-window-wrapper"
          style={{
            width: 'clamp(360px, 55vw, 780px)',
            zIndex: getZ('main'),
            position: 'relative',
          }}
          bodyStyle={{
            maxHeight: 'clamp(340px, 65vh, 640px)',
          }}
        >
          <h4 style={{ margin: '0 0 6px', fontSize: 30, color: '#003c74' }}>
            Andy Duong
          </h4>
          <p style={{ margin: '0 0 18px', fontSize: 18, color: '#555' }}>
            {portfolioData.title}
          </p>

          <p style={{ margin: '0 0 10px', fontSize: 17, textDecoration: 'underline', color: '#222' }}>
            about me
          </p>

  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
    <span style={{ fontSize: 18, color: '#555' }}>- studying math @ university of waterloo</span>
    <img src="/images/uw.avif" alt="UW" style={{ width: 20, height: 20, objectFit: 'contain', flexShrink: 0 }} />
  </div>
  <div style={{ marginBottom: 6 }}>
    <span style={{ fontSize: 18, color: '#555' }}>- into kaggle and rl competitions</span>
  </div>
  <div style={{ marginBottom: 6 }}>
    <span style={{ fontSize: 18, color: '#555' }}>- exploring computer architecture and fpga development</span>
  </div>
  <div style={{ marginBottom: 22 }}>
    <span style={{ fontSize: 18, color: '#555' }}>- i also cook a lot</span>
  </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {portfolioData.menuItems.map((item, index) => (
              <MenuButton
                key={item.id}
                item={item}
                index={index}
                isHovered={hoveredItem === item.id}
                onHover={() => setHoveredItem(item.id)}
                onLeave={() => setHoveredItem(null)}
                onClick={() => handleMenuClick(item.id)}
              />
            ))}
          </div>
        </XPWindow>
      )}

      {/* Sub-menu windows */}
      {subWindows.map(({ id, offset }) => (
        <XPWindow
          key={id}
          title={portfolioData.menuItems.find(m => m.id === id)?.label ?? ''}
          onClose={() => closeSubWindow(id)}
          onMouseDown={() => bringToFront(id)}
          scrollable
          resizable
          icon={`${id.replace(/\s+/g, '-')}.ico`}
          style={{
            position: 'fixed',
            top: `calc(15vh + ${offset}px)`,
            left: `calc(50vw - 220px + ${offset}px)`,
            width: (SUB_WINDOW_SIZES[id] ?? DEFAULT_SUB_WINDOW_SIZE).width,
            zIndex: getZ(id),
          }}
          bodyStyle={{ maxHeight: (SUB_WINDOW_SIZES[id] ?? DEFAULT_SUB_WINDOW_SIZE).maxHeight }}
        >
          {getWindowContent(id)}
        </XPWindow>
      ))}

      {/* Minesweeper window */}
      {minesweeperOpen && (
        <XPWindow
          title="minesweeper"
          icon="minesweeper.ico"
          onClose={() => { setMinesweeperOpen(false); setGlobalZOrder(prev => prev.filter(w => w !== 'minesweeper')); }}
          onMouseDown={() => bringToFront('minesweeper')}
          resizable
          style={{
            position: 'fixed',
            top: '8vh',
            left: 'calc(50vw - 260px)',
            width: 520,
            zIndex: getZ('minesweeper'),
          }}
          bodyStyle={{ padding: 0 }}
        >
          {/* Crop ~36px off the top to hide the iframe's own XP title bar */}
          <div style={{ overflow: 'hidden', height: 500 }}>

          </div>
        </XPWindow>
      )}

      {/* Project detail modals — siblings of ProjectsWindow, not children */}
      {openProjects.map((project) => (
        <ProjectModal
          key={project.title}
          project={project}
          onClose={() => closeProject(project)}
          onFocus={() => focusProject(project)}
          zIndex={getZ(`project-${project.title}`)}
          closeRequest={projectCloseReqs[project.title] ?? 0}
        />
      ))}

      {/* Projects window */}
      {projectsWindowOpen && (
        <ProjectsWindow
          projects={projects}
          onClose={closeProjectsWindow}
          closeRequest={projectsCloseReq}
          onFocus={() => bringToFront('projects')}
          zIndex={getZ('projects')}
          onProjectClick={project => void openProject(project)}
        />
      )}

      {/* Notes: a file explorer over src/notes */}
      {notesOpen && (
        <FileExplorerWindow
          onClose={closeNotesWindow}
          onFocus={() => bringToFront('notes')}
          zIndex={getZ('notes')}
          onOpenFile={file => openNoteFile(file)}
          path={explorerPath}
          onPathChange={setExplorerPath}
        />
      )}

      {/* One window per opened note — which application is decided by the
          file's extension. Switch on `app`, never on `type`: `type` also drives
          the icon and the Explorer's Type column, and conflating the two is how
          documents silently end up in Notepad. */}
      {openNotes.map((file, index) => {
        const windowProps = {
          key: file.path,
          file,
          offset: index * 22,
          onClose: () => closeNoteFile(file),
          onFocus: () => bringToFront(`note-${file.path}`),
          zIndex: getZ(`note-${file.path}`),
        };
        switch (file.app) {
          case 'imageviewer': return <ImageViewerWindow {...windowProps} />;
          case 'wordpad': return <WordPadWindow {...windowProps} />;
          case 'notepad': return <NotepadWindow {...windowProps} />;
        }
      })}

      {privacyOpen && (
        <PrivacyWindow
          onClose={closePrivacyWindow}
          onFocus={() => bringToFront('privacy')}
          zIndex={getZ('privacy')}
        />
      )}

      <SiteFooter
        onOpenPrivacy={() => {
          setPrivacyOpen(true);
          setGlobalZOrder(prev => [...prev.filter(w => w !== 'privacy'), 'privacy']);
        }}
      />
    </div>
  );
};

export default Portfolio;
