/**
 * En dev local, si l'app est ouverte via l'IP du PC (ex. test smartphone avec start:lan),
 * remplace localhost dans l'URL Supabase par cette IP pour que le téléphone atteigne le Docker du PC.
 */
export function resolveSupabaseUrlForBrowser(configuredUrl: string): string {
  if (typeof window === 'undefined') {
    return configuredUrl;
  }

  let apiUrl: URL;
  try {
    apiUrl = new URL(configuredUrl);
  } catch {
    return configuredUrl;
  }

  const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
  if (!localHosts.has(apiUrl.hostname)) {
    return configuredUrl;
  }

  const pageHost = window.location.hostname;
  if (localHosts.has(pageHost)) {
    return configuredUrl;
  }

  apiUrl.hostname = pageHost;
  return apiUrl.origin;
}
