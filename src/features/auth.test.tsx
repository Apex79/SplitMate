// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider, RequireAuth, safeReturn } from '../lib/auth'
import { AuthScreen } from './auth'

const { signIn } = vi.hoisted(() => ({ signIn: vi.fn() }))

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: (callback: (event: string, session: null) => void) => {
        queueMicrotask(() => callback('INITIAL_SESSION', null))
        return { data: { subscription: { unsubscribe() {} } } }
      },
      signInWithPassword: signIn,
    },
  },
}))

afterEach(() => {
  cleanup()
  signIn.mockReset()
})

describe('authentication routing', () => {
  it('redirects unauthenticated access to login and preserves the destination', async () => {
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/app/groups']}>
          <Routes>
            <Route element={<RequireAuth />}>
              <Route path="/app/groups" element={<p>Private groups</p>} />
            </Route>
            <Route path="/login" element={<AuthScreen mode="login" />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    )
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeTruthy()
    expect(screen.queryByText('Private groups')).toBeNull()
    expect(screen.getByRole('link', { name: 'Create an account' }).getAttribute('href')).toBe(
      '/register?next=%2Fapp%2Fgroups',
    )
  })

  it('rejects cross-origin and unapproved post-login destinations', () => {
    expect(safeReturn('//malicious.example/app')).toBe('/app')
    expect(safeReturn('/login')).toBe('/app')
    expect(safeReturn('/invite/ABC')).toBe('/invite/ABC')
  })

  it('validates an invalid login before calling Supabase', async () => {
    const user = userEvent.setup()
    render(
      <AuthProvider>
        <MemoryRouter>
          <AuthScreen mode="login" />
        </MemoryRouter>
      </AuthProvider>,
    )
    await user.type(screen.getByLabelText('Email'), 'not-an-email')
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByText('Enter a valid email address.')).toBeTruthy()
    expect(screen.getByText('Enter your password.')).toBeTruthy()
    expect(signIn).not.toHaveBeenCalled()
  })

  it('prevents repeated login submissions while a request is in flight', async () => {
    let settle: ((result: { error: Error }) => void) | undefined
    signIn.mockImplementation(
      () =>
        new Promise((resolve) => {
          settle = resolve
        }),
    )
    const user = userEvent.setup()
    render(
      <AuthProvider>
        <MemoryRouter>
          <AuthScreen mode="login" />
        </MemoryRouter>
      </AuthProvider>,
    )
    await user.type(screen.getByLabelText('Email'), 'alex@example.test')
    await user.type(screen.getByLabelText('Password', { exact: true }), 'example-password')
    await user.dblClick(screen.getByRole('button', { name: 'Log in' }))
    expect(signIn).toHaveBeenCalledTimes(1)
    settle?.({ error: new Error('Invalid login credentials') })
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('Invalid login credentials'),
    )
  })
})
