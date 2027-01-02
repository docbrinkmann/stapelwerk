import { describe, it, expect } from 'vitest'
import { findDangerousBindMount, assertSafeBindMounts } from '../bind-mount-guard'

describe('findDangerousBindMount', () => {
  it('flags the Docker socket', () => {
    expect(findDangerousBindMount([{ hostPath: '/var/run/docker.sock', containerPath: '/x' }]))
      .toBe('/var/run/docker.sock')
  })

  it('flags the host root and sensitive dirs', () => {
    expect(findDangerousBindMount([{ hostPath: '/', containerPath: '/host' }])).toBe('/')
    expect(findDangerousBindMount([{ hostPath: '/etc/shadow', containerPath: '/x' }])).toBe('/etc/shadow')
    expect(findDangerousBindMount([{ hostPath: '/root/.ssh', containerPath: '/x' }])).toBe('/root/.ssh')
    expect(findDangerousBindMount([{ hostPath: '/var/lib/docker', containerPath: '/x' }])).toBe('/var/lib/docker')
  })

  it('normalizes trailing/duplicate slashes before matching', () => {
    expect(findDangerousBindMount([{ hostPath: '/var/run//', containerPath: '/x' }])).toBe('/var/run//')
    expect(findDangerousBindMount([{ hostPath: '/etc/', containerPath: '/x' }])).toBe('/etc/')
  })

  it('allows a normal app data path and named/relative volumes', () => {
    expect(findDangerousBindMount([{ hostPath: '/opt/appdata/nextcloud', containerPath: '/data' }])).toBeNull()
    expect(findDangerousBindMount([{ hostPath: '/srv/media', containerPath: '/media' }])).toBeNull()
    expect(findDangerousBindMount([{ hostPath: 'named-vol', containerPath: '/data' }])).toBeNull()
    expect(findDangerousBindMount([{ hostPath: './rel', containerPath: '/data' }])).toBeNull()
    expect(findDangerousBindMount(undefined)).toBeNull()
  })

  it('does not confuse a sibling prefix (/etcetera) with /etc', () => {
    expect(findDangerousBindMount([{ hostPath: '/etcetera/data', containerPath: '/x' }])).toBeNull()
  })

  // Docker and compose read these differently from how they are written.
  it.each([
    '/opt/../etc', '/opt/./../var/run/docker.sock', '/srv/..', '//etc', '/opt//..//root',
    '../../etc', '..', 'data/../../../etc', './../..', '~', '~/.ssh', '~root',
    '${X:-/}', '$HOME', '/srv/$X', '/:/host', 'c:/etc', '/srv\n/etc', ' /etc', '.', './', '',
  ])('flags %j', (hostPath) => {
    expect(findDangerousBindMount([{ hostPath, containerPath: '/x' }])).toBe(hostPath)
  })

  it.each([
    '/var', '/var/lib', '/var/spool/cron', '/var/lib/dpkg', '/usr', '/usr/local/bin', '/bin', '/sbin', '/lib', '/lib64', '/snap',
    '/sysroot/etc', '/.snapshots/1/snapshot/etc', '/tmp', '/tmp/bms-deploy/bms-other', '/opt', '/opt/stapelwerk/.env.production',
  ])(
    'flags %s, a system folder or a parent of one',
    (hostPath) => {
      expect(findDangerousBindMount([{ hostPath, containerPath: '/x' }])).toBe(hostPath)
    },
  )

  it.each(['/data:/etc', '/data:rw', '$X', 'data', '', '/x/$Y'])('flags the container path %j', (containerPath) => {
    expect(findDangerousBindMount([{ hostPath: '/srv/x', containerPath }])).not.toBeNull()
  })

  // Logs are what Promtail in the catalog asks for
  it.each(['/srv', '/mnt/user/media', '/data', '/opt/a..b', '/opt/appdata', '/volume1/docker', '/var/log', '/var/media', '/tmp/transcode', './conf', 'conf/nginx', 'my-volume_1.0'])(
    'allows %s',
    (hostPath) => {
      expect(findDangerousBindMount([{ hostPath, containerPath: '/x' }])).toBeNull()
    },
  )
})

describe('assertSafeBindMounts', () => {
  it('throws on a dangerous mount and names the path', () => {
    expect(() =>
      assertSafeBindMounts([
        { configuration: { volumeMounts: [{ hostPath: '/var/run/docker.sock', containerPath: '/s' }] } },
      ]),
    ).toThrow(/docker\.sock/)
  })

  it('passes a stack with only safe mounts', () => {
    expect(() =>
      assertSafeBindMounts([
        { configuration: { volumeMounts: [{ hostPath: '/opt/data', containerPath: '/data' }] } },
        { configuration: {} },
        {},
      ]),
    ).not.toThrow()
  })
})
