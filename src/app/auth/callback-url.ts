/**
 * Where to go after sign-in. The address comes with the link somebody opened, so
 * it only counts when it belongs to this app.
 */
export function localPath(value: string | null | undefined, origin: string): string {
  try {
    const url = new URL(value || '/dashboard', origin)
    // A path that starts with "//" is an address of its own once it is followed
    if (url.origin === origin && !url.username && !url.pathname.startsWith('//')) {
      return url.pathname + url.search + url.hash
    }
  } catch {
    // not an address at all
  }
  return '/dashboard'
}
