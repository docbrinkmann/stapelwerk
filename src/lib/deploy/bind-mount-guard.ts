import { posix } from 'path'

/**
 * Deploy-time guard against dangerous host bind mounts.
 *
 * "Deploy to this server" runs a stack's generated compose against the host
 * Docker socket. A service's `volumeMounts` are user-controlled, so without this
 * guard an authenticated user could bind-mount `/` or the Docker socket into
 * their container and take over the host. The save-time validator only warns and
 * does not run on the deploy path — this is the enforcing check.
 *
 * It judges the path Docker will use, not the text: `..` is resolved, and what
 * compose would read differently (`~`, `$NAME`, `a:b`) is refused. It cannot see
 * symlinks on the host, so whoever deploys here still has to be trusted — see
 * assertDirectDeploy.
 */

/** Folders a stack must not see. Their parents contain them, so those are out too. */
const BLOCKED = [
  // the system
  '/bin', '/boot', '/dev', '/etc', '/home', '/lib', '/lib32', '/lib64', '/libx32', '/proc', '/root', '/run',
  '/sbin', '/snap', '/sys', '/usr', '/var/backups', '/var/lib', '/var/run', '/var/spool',
  // the real root on Fedora CoreOS/Silverblue and openSUSE
  '/sysroot', '/.snapshots',
  // this app (docs/SERVER_SETUP.md) and the folders of the other stacks it deployed
  '/opt/stapelwerk', '/tmp/bms-deploy',
]

/** Characters with a meaning in compose's `host:container` text, and control characters. */
const SPECIAL = /[$:\x00-\x1f]/

export interface BindMountLike {
  hostPath?: unknown
  containerPath?: unknown
}

function isSafeHostPath(hostPath: string): boolean {
  if (SPECIAL.test(hostPath) || hostPath !== hostPath.trim() || hostPath.startsWith('~')) return false
  const path = posix.normalize(`${hostPath}/`) // with a slash at the end, `/etcetera` is not in `/etc`
  // Named volumes and folders below the compose file, not that folder itself.
  if (!path.startsWith('/')) return hostPath !== '' && path !== './' && !path.startsWith('../')
  return !BLOCKED.some((blocked) => path.startsWith(`${blocked}/`) || `${blocked}/`.startsWith(path))
}

/**
 * Return the first dangerous mount path found, or null if all mounts are safe.
 */
export function findDangerousBindMount(
  mounts: readonly BindMountLike[] | undefined,
): string | null {
  for (const { hostPath, containerPath } of mounts ?? []) {
    if (typeof hostPath !== 'string' || !isSafeHostPath(hostPath)) return String(hostPath)
    if (typeof containerPath !== 'string' || !containerPath.startsWith('/') || SPECIAL.test(containerPath)) {
      return String(containerPath)
    }
  }
  return null
}

/**
 * Throw if any service in the persisted stack bind-mounts a sensitive host path.
 * Call on the local-socket deploy path before handing compose to Docker.
 */
export function assertSafeBindMounts(
  services: ReadonlyArray<{ configuration?: { volumeMounts?: readonly BindMountLike[] } }>,
): void {
  for (const svc of services) {
    const bad = findDangerousBindMount(svc.configuration?.volumeMounts)
    if (bad !== null) {
      throw new Error(
        `Refusing to deploy: this mount is not allowed on this server (${bad}). ` +
          `Use a folder outside the system, such as /srv or /mnt.`,
      )
    }
  }
}
