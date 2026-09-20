/**
 * Copies a site-relative path as an absolute URL.
 *
 * Lives outside the component files so react-refresh keeps working — a module
 * that exports both components and plain functions loses fast refresh.
 */
export async function copyPermalink(urlPath: string): Promise<void> {
  const absolute = `${window.location.origin}${urlPath}`;
  try {
    await navigator.clipboard.writeText(absolute);
  } catch {
    // The clipboard API needs a secure context and permission; showing the URL
    // means the link is never simply unobtainable.
    window.prompt('Copy this link:', absolute);
  }
}
