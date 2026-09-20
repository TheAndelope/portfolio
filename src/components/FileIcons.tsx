import React from 'react';

/**
 * Inline XP-flavoured file/folder icons so the notes explorer needs no
 * extra image assets.
 */

interface IconProps {
  size?: number;
}

export const FolderIcon: React.FC<IconProps> = ({ size = 32 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <defs>
      <linearGradient id="fld-back" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#ffd98a" />
        <stop offset="100%" stopColor="#f0a939" />
      </linearGradient>
      <linearGradient id="fld-front" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#ffe9b4" />
        <stop offset="100%" stopColor="#f5b53f" />
      </linearGradient>
    </defs>
    <path d="M2 7h10l3 3h15v17a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7z" fill="url(#fld-back)" stroke="#c07d15" strokeWidth="1" />
    <path d="M4 13h26l-3 15a2 2 0 0 1-2 1.6H4.6A1.6 1.6 0 0 1 3 28L4 13z" fill="url(#fld-front)" stroke="#c07d15" strokeWidth="1" />
  </svg>
);

export const TextFileIcon: React.FC<IconProps> = ({ size = 32 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <path d="M6 2h13l7 7v21a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" fill="#ffffff" stroke="#8a8a8a" strokeWidth="1" />
    <path d="M19 2l7 7h-7V2z" fill="#e4e4e4" stroke="#8a8a8a" strokeWidth="1" />
    <g stroke="#7f9db9" strokeWidth="1.4" strokeLinecap="round">
      <path d="M9 14h13M9 18h13M9 22h13M9 26h8" />
    </g>
  </svg>
);

/**
 * A WordPad document — the `.doc` files, i.e. rendered posts.
 *
 * Unlike its siblings here this is a real 16×16 .ico rather than drawn inline,
 * so it renders nearest-neighbour when scaled up. That keeps a 2× grid icon
 * crisply chunky instead of blurry — and it is how XP looked when an app only
 * shipped a small icon. Dropping a 32×32 image into the same .ico file would be
 * picked up automatically by the browser.
 */
export const DocFileIcon: React.FC<IconProps> = ({ size = 32 }) => (
  <img
    src="/icons/wordpad.ico"
    alt=""
    aria-hidden="true"
    width={size}
    height={size}
    style={{ imageRendering: 'pixelated', display: 'block', flexShrink: 0 }}
  />
);

export const ImageFileIcon: React.FC<IconProps> = ({ size = 32 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <path d="M6 2h13l7 7v21a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" fill="#ffffff" stroke="#8a8a8a" strokeWidth="1" />
    <path d="M19 2l7 7h-7V2z" fill="#e4e4e4" stroke="#8a8a8a" strokeWidth="1" />
    <rect x="8" y="14" width="16" height="12" fill="#bfe3f8" stroke="#5a8ab0" strokeWidth="1" />
    <circle cx="12" cy="18" r="1.8" fill="#ffe9a8" stroke="#c9a33c" strokeWidth="0.8" />
    <path d="M9 25l4.5-5 3 3.2 3-2.4L23 25H9z" fill="#5f9b43" />
  </svg>
);

export const UpIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
    <path d="M2 4h4l1.5 1.5H14V13H2V4z" fill="#f0c063" stroke="#a97c19" strokeWidth="1" />
    <path d="M8 11V6M8 5l-2.6 2.6M8 5l2.6 2.6" stroke="#16610f" strokeWidth="1.8" fill="none" strokeLinecap="round" />
  </svg>
);

export const BackIcon: React.FC<IconProps & { flipped?: boolean }> = ({ size = 16, flipped }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    aria-hidden="true"
    style={flipped ? { transform: 'scaleX(-1)' } : undefined}
  >
    <circle cx="8" cy="8" r="7" fill="#3f8fe0" stroke="#1c58a8" strokeWidth="1" />
    <path d="M10 4L5.5 8l4.5 4V4z" fill="#ffffff" />
  </svg>
);
