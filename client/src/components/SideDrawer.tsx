import { useEffect } from 'react';
import {
  ChevronRight,
  FileText,
  ImagePlus,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  Settings,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import type { ThemeMode } from '../types';

interface SideDrawerProps {
  open: boolean;
  currentPath: string;
  onClose: () => void;
  onNavigate: (path: string) => void;
}

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string; icon: typeof Sun }> = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

export function SideDrawer({ open, currentPath, onClose, onNavigate }: SideDrawerProps) {
  const { theme, setTheme } = useTheme();
  const { user, logout } = useAuth();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const go = (path: string) => {
    onNavigate(path);
    onClose();
  };

  const handleLogout = async () => {
    await logout();
    onClose();
    if (currentPath === '/settings') {
      onNavigate('/');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Menu">
      <div
        className="fixed inset-0 bg-black/35 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="relative z-10 flex h-dvh w-72 max-w-[82vw] flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-4 shadow-xl">
        <div className="flex items-center justify-between gap-3 pb-4">
          <button
            type="button"
            onClick={() => go('/')}
            className="flex items-center gap-2.5 text-left focus:outline-none"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
              <FileText className="h-4 w-4" />
            </span>
            <span className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              PDF Lite
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="space-y-1 pt-1" aria-label="Primary">
          <button
            type="button"
            onClick={() => go('/')}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
              currentPath === '/'
                ? 'border border-indigo-500/20 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                : 'border border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ImagePlus className="h-4 w-4 shrink-0" />
            <span>Image to PDF</span>
          </button>

          <button
            type="button"
            onClick={() => go('/settings')}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
              currentPath === '/settings'
                ? 'border border-indigo-500/20 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                : 'border border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Settings className="h-4 w-4 shrink-0" />
            <span>Settings</span>
          </button>
        </nav>

        <div className="mt-auto space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
          <div>
            <span className="mb-1.5 block px-1 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              Theme
            </span>
            <div
              className="grid grid-cols-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1"
              role="group"
              aria-label="Theme"
            >
              {THEME_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = theme === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTheme(opt.value)}
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {user ? (
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => go('/settings')}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2.5 text-left text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]/80"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <UserCheck className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                  <span className="truncate">{user.name}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              </button>

              <button
                type="button"
                onClick={() => void handleLogout()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2.5 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => go('/login')}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]/80"
            >
              <LogIn className="h-4 w-4" />
              <span>Sign in</span>
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
