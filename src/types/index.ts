export interface Project {
  title: string;
  tagline: string;
  description?: string; // longer write-up; falls back to tagline if absent
  technologies?: string[];
  /**
   * One or more category ids from `projectCategories` (src/data/projects.ts).
   * A project shows up under every category it lists. Omit and it only shows
   * under "all".
   */
  categories?: string[];
  /**
   * Name of the write-up in `src/projects/` (without the .md), if it differs
   * from the slugified title. See src/utils/projectDocs.ts.
   */
  doc?: string;
  link?: string;
  video?: string;      // short preview clip
  videoUrl?: string;   // link to full video (falls back to preview if empty)
  image?: string;      // static photo/image thumbnail
}

export interface ProjectCategory {
  id: string;
  label: string;
}

export interface MenuItem {
  id: string;
  label: string;
  icon: string;
  content: string | string[];
}

export interface PortfolioData {
  name: string;
  title: string;
  menuItems: MenuItem[];
}
