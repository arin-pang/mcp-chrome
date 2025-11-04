import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';
import { useAuth } from './hooks/useAuth';
import { ChatComponent } from './components/ChatComponent';
import { AssistantRuntimeProvider } from '@assistant-ui/react';
import { useChatRuntime } from '@assistant-ui/react-ai-sdk';
import { DefaultChatTransport, UIMessage } from 'ai';

export function Sidebar() {
  const { accessToken, idToken, isLoading, login, logout } = useAuth();

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-full min-h-screen p-6">
        <Loader2 className="h-8 w-8 animate-spin text-gray-500" />
      </div>
    );
  }

  return !accessToken?.length || !idToken?.length ? (
    <div className="flex flex-col items-center justify-center h-full min-h-screen p-6 space-y-6">
      <header className="text-center">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">MCP-Chrome-Anywhere</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Welcome! Please log in to continue.
        </p>
      </header>

      <main className="w-full">
        <Button onClick={login} className="w-full">
          Login
        </Button>
      </main>
    </div>
  ) : (
    <>
      <ChatComponent idToken={idToken} />
      {/* <main className="w-full">
        <Button onClick={logout} className="w-full">
          Logout
        </Button>
      </main> */}
    </>
  );
}
