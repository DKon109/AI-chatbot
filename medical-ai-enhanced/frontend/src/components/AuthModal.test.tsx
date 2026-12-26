import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../contexts/AuthContext';
import AuthModal from './AuthModal';

const { post, get } = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn() }));

vi.mock('axios', () => ({
  default: {
    create: () => ({
      post,
      get,
      interceptors: {
        request: { use: vi.fn() },
        response: { use: vi.fn() },
      },
    }),
    isAxiosError: (error: { isAxiosError?: boolean }) => !!error?.isAxiosError,
    isCancel: () => false,
  },
}));

const email = 'synthetic-auth-test@example.invalid';
const password = 'fictional-test-password';
const name = 'Fictional Test User';
const token = 'synthetic-test-token';
const user = { id: 'synthetic-id', email, userType: 'patient', name };

const renderModal = (mode: 'login' | 'register') => {
  const onClose = vi.fn();
  render(
    <MemoryRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<AuthModal mode={mode} userType="patient" onClose={onClose} />} />
          <Route path="/patient" element={<h1>Test dashboard</h1>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
  return onClose;
};

const fillCredentials = (mode: 'login' | 'register') => {
  fireEvent.change(screen.getByPlaceholderText('Enter your email'), { target: { value: email } });
  fireEvent.change(screen.getByPlaceholderText('Enter your password'), { target: { value: password } });
  if (mode === 'register') {
    fireEvent.change(screen.getByPlaceholderText('Enter your full name'), { target: { value: name } });
    fireEvent.change(screen.getByPlaceholderText('Confirm your password'), { target: { value: password } });
  }
  fireEvent.click(screen.getByRole('button', { name: mode === 'register' ? 'Create Account' : 'Login' }));
};

describe('authentication logging', () => {
  beforeEach(() => {
    localStorage.clear();
    post.mockReset();
    get.mockReset();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it.each(['login', 'register'] as const)('completes %s and stores the session without logging credentials or tokens', async (mode) => {
    post.mockResolvedValue({ data: { success: true, message: 'Success', data: { user, token } } });
    const onClose = renderModal(mode);
    fillCredentials(mode);

    expect(await screen.findByRole('heading', { name: 'Test dashboard' })).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/auth/' + mode,
      mode === 'register' ? { email, password, userType: 'patient', name } : { email, password, userType: 'patient' });
    expect(localStorage.getItem('token')).toBe(token);
    expect(JSON.parse(localStorage.getItem('user') || '{}')).toEqual(user);
    expect(onClose).toHaveBeenCalledOnce();
    expect(console.log).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  it.each(['login', 'register'] as const)('shows a %s failure without logging the raw request or error', async (mode) => {
    post.mockRejectedValue({
      isAxiosError: true,
      config: { data: { email, password }, headers: { Authorization: 'Bearer ' + token } },
      response: { status: 400, data: { error: 'Synthetic validation failure' } },
    });
    const onClose = renderModal(mode);
    fillCredentials(mode);

    expect(await screen.findByText('Synthetic validation failure')).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(console.log).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  it('clears an invalid session without logging the profile request error', async () => {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
    get.mockRejectedValue({ config: { headers: { Authorization: 'Bearer ' + token } } });
    renderModal('login');
    await waitFor(() => expect(localStorage.getItem('token')).toBeNull());
    expect(localStorage.getItem('user')).toBeNull();
    expect(console.log).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });
});
