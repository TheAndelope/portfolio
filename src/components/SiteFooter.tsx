import React from 'react';

interface SiteFooterProps {
  onOpenPrivacy: () => void;
}

/** Small print, pinned to the bottom-right corner of the desktop. */
export const SiteFooter: React.FC<SiteFooterProps> = ({ onOpenPrivacy }) => (
  <div className="site-footer">
    <span>&copy; {new Date().getFullYear()} Andy Duong</span>
    <span className="site-footer-sep">·</span>
    <a
      href="https://creativecommons.org/licenses/by-nc/4.0/"
      target="_blank"
      rel="noopener noreferrer license"
    >
      CC BY-NC 4.0
    </a>
    <span className="site-footer-sep">·</span>
    <button type="button" onClick={onOpenPrivacy}>
      privacy
    </button>
  </div>
);
