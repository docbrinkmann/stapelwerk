import React from 'react'
import { it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { VolumeMountEditor } from '../VolumeMountEditor'

// Mounts of a template or an imported stack have no id: removing one took them all
it('changes the mount that was clicked, also without an id', () => {
  const mounts = [{ hostPath: '/srv/a', containerPath: '/a' }, { hostPath: '/srv/b', containerPath: '/b' }]
  const onChange = vi.fn()
  render(<VolumeMountEditor service={{ volumes: [] } as any} volumeMounts={mounts} onChange={onChange} />)
  fireEvent.click(screen.getAllByTestId('remove-volume-mount')[0])
  expect(onChange).toHaveBeenLastCalledWith([mounts[1]])
  fireEvent.click(screen.getAllByRole('checkbox')[1])
  expect(onChange).toHaveBeenLastCalledWith([mounts[0], { ...mounts[1], readOnly: true }])
})
