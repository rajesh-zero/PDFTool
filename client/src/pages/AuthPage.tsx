import { useState, type FormEvent } from 'react';
import { ArrowLeft } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';

interface AuthPageProps {
  initialMode?: 'login' | 'register';
  onSuccess: () => void;
  onBack: () => void;
}

export function AuthPage({ initialMode = 'login', onSuccess, onBack }: AuthPageProps) {
  const { allowRegistration, setUser } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>(
    allowRegistration ? initialMode : 'login'
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveMode = allowRegistration ? mode : 'login';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res =
        effectiveMode === 'register'
          ? await api.register({ name, email, password })
          : await api.login({ email, password });
      setUser(res.user);
      onSuccess();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to reach server. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-md px-4 py-8 sm:px-6 sm:py-12">
      <button
        type="button"
        onClick={onBack}
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to converter</span>
      </button>

      <div className="surface-card rounded-2xl p-6 shadow-xs sm:p-7">
        <h1 className="text-lg font-semibold text-[var(--text-primary)]">
          {effectiveMode === 'register' ? 'Create an account' : 'Sign in to PDF Lite'}
        </h1>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Sync your default size presets and view your local export log across devices.
        </p>

        {allowRegistration && (
          <div className="mt-4 flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                effectiveMode === 'login'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                effectiveMode === 'register'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              Create account
            </button>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          {effectiveMode === 'register' && (
            <div>
              <label htmlFor="auth-name" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Morgan"
                className="input-field w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="input-field w-full rounded-xl px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={8}
              autoComplete={effectiveMode === 'register' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="input-field w-full rounded-xl px-3 py-2 text-sm"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:opacity-50"
          >
            {submitting
              ? 'Please wait...'
              : effectiveMode === 'register'
                ? 'Create account'
                : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
