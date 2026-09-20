import React, { useEffect, useState } from 'react';

export interface MenuEntry {
  label: string;
  /** Renders a checkmark in the gutter. */
  checked?: boolean;
  /** Draws a separator rule above this entry. */
  separatorBefore?: boolean;
  onSelect: () => void;
}

/** Menu title -> its entries, in display order. */
export type MenuSpec = Record<string, MenuEntry[]>;

/**
 * The menu bar shared by Notepad and WordPad. Behaves like a real one: click a
 * title to open it, hover to slide between titles while one is open, and any
 * click outside the bar dismisses it.
 */
export const XPMenuBar: React.FC<{ menus: MenuSpec }> = ({ menus }) => {
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('.notepad-menubar')) setOpenMenu(null);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [openMenu]);

  return (
    <div className="notepad-menubar">
      {Object.keys(menus).map(id => (
        <div key={id} className="notepad-menu">
          <button
            type="button"
            className={`notepad-menu-title${openMenu === id ? ' notepad-menu-title-open' : ''}`}
            onClick={() => setOpenMenu(current => (current === id ? null : id))}
            onMouseEnter={() => setOpenMenu(current => (current ? id : current))}
          >
            {id}
          </button>
          {openMenu === id && (
            <div className="notepad-menu-dropdown">
              {menus[id].map(entry => (
                <React.Fragment key={entry.label}>
                  {entry.separatorBefore && <div className="notepad-menu-separator" />}
                  <button
                    type="button"
                    className="notepad-menu-entry"
                    onClick={() => { entry.onSelect(); setOpenMenu(null); }}
                  >
                    <span className="notepad-menu-check">{entry.checked ? '✓' : ''}</span>
                    {entry.label}
                  </button>
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
