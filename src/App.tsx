import { useEffect, useState } from 'react';
import { AuthScreen } from './components/AuthScreen';
import { ChatWorkspace } from './components/ChatWorkspace';
import { appConfig } from './config/appConfig';
import { useTheme } from './hooks/useTheme';
import type { PublicUser } from './types/chat';

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [session, setSession] = useState<{
    token: string;
    user: PublicUser;
  } | null>(null);

  useEffect(() => {
    document.title = `${appConfig.appName} — Secure Cross-Platform Messaging`;
  }, []);

  if (!session) {
    return (
      <AuthScreen
        theme={theme}
        onToggleTheme={toggleTheme}
        onAuthenticated={({ token, user }) => setSession({ token, user })}
      />
    );
  }

  return (
    <ChatWorkspace
      token={session.token}
      initialUser={session.user}
      theme={theme}
      onToggleTheme={toggleTheme}
      onLoggedOut={() => setSession(null)}
    />
  );
}
