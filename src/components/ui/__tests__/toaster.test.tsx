import { act, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Toaster } from '../toaster'
import { toast } from '../use-toast'

describe('Toaster', () => {
  it('shows what toast() queues', () => {
    render(<Toaster />)
    act(() => {
      toast({ title: 'Stack is now public', description: 'Anyone with the link can view it.' })
    })
    expect(screen.getByText('Stack is now public')).toBeInTheDocument()
    expect(screen.getByText('Anyone with the link can view it.')).toBeInTheDocument()
  })
})
