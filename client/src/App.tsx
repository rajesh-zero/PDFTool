import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { Header } from './components/Header';
import { ConverterWorkspace } from './components/ConverterWorkspace';
import { AuthPage } from './pages/AuthPage';
import { SettingsPage } from './pages/SettingsPage';

function AppShell() {
  const { user, loading } = useAuth();
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname || '/');

  useEffect(() => {
    const onPopState = () => {
      setCurrentPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState(null, '', path);
    }
    setCurrentPath(path);
  };

  let content = <ConverterWorkspace />;

  if (currentPath === '/login' || currentPath === '/register') {
    content = (
      <AuthPage
        initialMode={currentPath === '/register' ? 'register' : 'login'}
        onSuccess={() => navigate('/')}
        onBack={() => navigate('/')}
      />
    );
  } else if (currentPath === '/settings') {
    if (!loading && !user) {
      content = (
        <AuthPage
          initialMode="login"
          onSuccess={() => navigate('/settings')}
          onBack={() => navigate('/')}
        />
      );
    } else {
      content = <SettingsPage onBack={() => navigate('/')} />;
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <Header currentPath={currentPath} onNavigate={navigate} />
      <main className="flex-1">{content}</main>
    </div>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
