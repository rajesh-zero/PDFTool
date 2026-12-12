import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Copy, Download, KeyRound, LogIn, Plus, Trash2 } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import type {
  ApiToken,
  ConversionEntry,
  ImageFilter,
  PageFormat,
  QualityPreset,
  ThemeMode,
} from '../types';
import { formatBytes } from '../utils/format';
import { loadLocalPreferences, saveLocalPreferences } from '../utils/preferences';

interface SettingsPageProps {
  onBack: () => void;
  onSignIn: () => void;
}

export function SettingsPage({ onBack, onSignIn }: SettingsPageProps) {
  const { user, setUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const localPrefs = loadLocalPreferences();

  const [defaultPreset, setDefaultPreset] = useState<Exclude<QualityPreset, 'custom'>>(
    user?.defaultPreset || localPrefs.defaultPreset
  );
  const [defaultPageSize, setDefaultPageSize] = useState<PageFormat>(
    user?.defaultPageSize || localPrefs.defaultPageSize
  );
  const [defaultFilter, setDefaultFilter] = useState<ImageFilter>(
    user?.defaultFilter || localPrefs.defaultFilter
  );
  const [themePref, setThemePref] = useState<ThemeMode>(user?.themePreference || theme);
  const [prefStatus, setPrefStatus] = useState<string | null>(null);

  const [entries, setEntries] = useState<ConversionEntry[]>([]);
  const [tokens, setTokens] = useState<ApiToken[]>([]);
  const [tokenName, setTokenName] = useState('');
  const [newPlaintextToken, setNewPlaintextToken] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setDefaultPreset(user.defaultPreset);
    setDefaultPageSize(user.defaultPageSize);
    setDefaultFilter(user.defaultFilter || 'photo');
    setThemePref(user.themePreference);

    void (async () => {
      try {
        const [histRes, tokRes] = await Promise.all([api.listConversions(50), api.listTokens()]);
        setEntries(histRes.entries);
        setTokens(tokRes.tokens);
      } catch {
        // Ignore transient fetch errors
      }
    })();
  }, [user]);

  const savePreferences = async (e: FormEvent) => {
    e.preventDefault();
    setPrefStatus(null);
    setErrorMsg(null);
    saveLocalPreferences({
      defaultPreset,
      defaultPageSize,
      defaultFilter,
    });
    setTheme(themePref);

    if (!user) {
      setPrefStatus('Preferences saved on this device.');
      return;
    }

    try {
      const res = await api.updatePreferences({
        defaultPreset,
        defaultPageSize,
        defaultFilter,
        themePreference: themePref,
      });
      setUser(res.user);
      setPrefStatus('Preferences saved.');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Failed to save preferences');
    }
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordStatus(null);
    setErrorMsg(null);
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setPasswordStatus('Password updated. Active API keys were revoked.');
      const tokRes = await api.listTokens();
      setTokens(tokRes.tokens);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Failed to update password');
    }
  };

  const handleCreateToken = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const res = await api.createToken(tokenName);
      setTokens((prev) => [res.token, ...prev]);
      setNewPlaintextToken(res.plaintext);
      setTokenName('');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Failed to create API key');
    }
  };

  const handleRevokeToken = async (id: number) => {
    try {
      await api.revokeToken(id);
      setTokens((prev) =>
        prev.map((tok) =>
          tok.id === id ? { ...tok, revokedAt: new Date().toISOString() } : tok
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Failed to revoke API key');
    }
  };

  const handleDeleteEntry = async (id: number) => {
    try {
      await api.deleteConversion(id);
      setEntries((prev) => prev.filter((item) => item.id !== id));
    } catch {
      // Ignore error
    }
  };

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to converter</span>
        </button>
        <span className="text-xs text-[var(--text-muted)]">
          {user ? user.email : 'Local device settings'}
        </span>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      <form onSubmit={(e) => void savePreferences(e)} className="surface-card rounded-2xl p-5 shadow-xs">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Default Settings</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="pref-preset" className="mb-1 block text-xs text-[var(--text-secondary)]">
              Size & Resize
            </label>
            <select
              id="pref-preset"
              value={defaultPreset}
              onChange={(e) =>
                setDefaultPreset(e.target.value as Exclude<QualityPreset, 'custom'>)
              }
              className="input-field w-full rounded-xl px-3 py-2 text-sm"
            >
              <option value="under_1mb">Under 1 MB</option>
              <option value="compact_500kb">Compact (&lt; 500 KB)</option>
              <option value="high_quality">High Quality</option>
              <option value="original">Original</option>
            </select>
          </div>

          <div>
            <label htmlFor="pref-filter" className="mb-1 block text-xs text-[var(--text-secondary)]">
              Style / Filter
            </label>
            <select
              id="pref-filter"
              value={defaultFilter}
              onChange={(e) => setDefaultFilter(e.target.value as ImageFilter)}
              className="input-field w-full rounded-xl px-3 py-2 text-sm"
            >
              <option value="photo">Photo</option>
              <option value="colorpaper">Color Paper</option>
              <option value="blackwhite">B&amp;W</option>
            </select>
          </div>

          <div>
            <label htmlFor="pref-page" className="mb-1 block text-xs text-[var(--text-secondary)]">
              Page size
            </label>
            <select
              id="pref-page"
              value={defaultPageSize}
              onChange={(e) => setDefaultPageSize(e.target.value as PageFormat)}
              className="input-field w-full rounded-xl px-3 py-2 text-sm"
            >
              <option value="fit">Fit Image</option>
              <option value="a4">A4</option>
              <option value="letter">Letter</option>
            </select>
          </div>

          <div>
            <label htmlFor="pref-theme" className="mb-1 block text-xs text-[var(--text-secondary)]">
              Theme
            </label>
            <select
              id="pref-theme"
              value={themePref}
              onChange={(e) => setThemePref(e.target.value as ThemeMode)}
              className="input-field w-full rounded-xl px-3 py-2 text-sm"
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between">
          <span className="text-xs text-emerald-600 dark:text-emerald-400">{prefStatus || ''}</span>
          <button
            type="submit"
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            Save defaults
          </button>
        </div>
      </form>

      {user ? (
        <>
          <section className="surface-card rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">Export Log</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Metadata only — image files stay on your device.
                </p>
              </div>
              {entries.length > 0 && (
                <a
                  href="/api/conversions/export"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export CSV</span>
                </a>
              )}
            </div>

            {entries.length === 0 ? (
              <p className="mt-4 text-xs text-[var(--text-muted)]">
                No PDFs downloaded while signed in yet.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
                {entries.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-[var(--text-primary)]">
                        {entry.filename}
                      </div>
                      <div className="text-[var(--text-muted)]">
                        {entry.pageCount} {entry.pageCount === 1 ? 'page' : 'pages'} ·{' '}
                        {formatBytes(entry.outputBytes)} (from {formatBytes(entry.originalBytes)})
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteEntry(entry.id)}
                      aria-label="Delete log entry"
                      className="rounded p-1 text-[var(--text-muted)] hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="surface-card rounded-2xl p-5 shadow-xs">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">API Keys</h2>
            <form onSubmit={(e) => void handleCreateToken(e)} className="mt-3 flex gap-2">
              <input
                type="text"
                required
                value={tokenName}
                onChange={(e) => setTokenName(e.target.value)}
                placeholder="Key label (e.g. CLI script)"
                className="input-field flex-1 rounded-xl px-3 py-1.5 text-sm"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create</span>
              </button>
            </form>

            {newPlaintextToken && (
              <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                <div className="font-medium text-emerald-800 dark:text-emerald-200">
                  Copy this key now — it will not be shown again:
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[11px]">
                  <span className="truncate">{newPlaintextToken}</span>
                  <button
                    type="button"
                    onClick={() => void navigator.clipboard.writeText(newPlaintextToken)}
                    className="shrink-0 text-indigo-600 hover:text-indigo-700"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {tokens.length > 0 && (
              <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
                {tokens.map((tok) => (
                  <li key={tok.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <KeyRound className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      <div>
                        <div className="font-medium text-[var(--text-primary)]">{tok.name}</div>
                        <div className="font-mono text-[11px] text-[var(--text-muted)]">
                          {tok.tokenPrefix}… {tok.revokedAt ? '(revoked)' : ''}
                        </div>
                      </div>
                    </div>
                    {!tok.revokedAt && (
                      <button
                        type="button"
                        onClick={() => void handleRevokeToken(tok.id)}
                        className="rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:text-rose-600"
                      >
                        Revoke
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <form onSubmit={(e) => void handlePasswordChange(e)} className="surface-card rounded-2xl p-5 shadow-xs">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Change Password</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <input
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                className="input-field rounded-xl px-3 py-2 text-sm"
              />
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (8+ chars)"
                className="input-field rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <div className="mt-3 flex items-center justify-between">
              <span className="text-xs text-emerald-600 dark:text-emerald-400">
                {passwordStatus || ''}
              </span>
              <button
                type="submit"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                Update password
              </button>
            </div>
          </form>
        </>
      ) : (
        <section className="surface-card flex flex-col justify-between gap-3 rounded-2xl p-5 shadow-xs sm:flex-row sm:items-center">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Sync across devices</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Sign in to sync your default preferences and keep an export log.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>Sign in</span>
          </button>
        </section>
      )}
    </div>
  );
}
