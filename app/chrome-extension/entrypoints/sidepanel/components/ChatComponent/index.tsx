import {
  createChat,
  deleteChat,
  loadThreadList,
  Thread,
  updateThreadTitle,
} from '@/utils/chat-store';
import { useState, useEffect } from 'react';
import { ChatSession } from './Session';
import { Loader2 } from 'lucide-react';

export function ChatComponent(props: { idToken: string }) {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [chatId, setChatId] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  const handleNewThread = async () => {
    const newId = await createChat();
    const newThreads = await loadThreadList();
    setThreads(newThreads);
    setChatId(newId);
  };

  const handleSelectThread = (id: string) => {
    if (id === chatId) return;
    setChatId(id);
  };

  const handleDeleteThread = async (id: string) => {
    const newThreads = await deleteChat(id);
    setThreads(newThreads);

    if (chatId === id) {
      const newActiveId = newThreads[0]?.id;
      if (newActiveId) {
        setChatId(newActiveId);
      } else {
        await handleNewThread();
      }
    }
  };

  const handleThreadTitleChange = async (id: string, newTitle: string) => {
    const newThreads = await updateThreadTitle(id, newTitle);
    setThreads(newThreads);
  };

  useEffect(() => {
    (async () => {
      setIsLoading(true);
      const loadedThreads = await loadThreadList();
      if (!loadedThreads.length) {
        const newId = await createChat();
        const newThreads = await loadThreadList();
        setThreads(newThreads);
        setChatId(newId);
      } else {
        setThreads(loadedThreads);
        setChatId(loadedThreads[0].id);
      }
      setIsLoading(false);
    })();
  }, []);

  if (!props.idToken?.length || isLoading || !chatId?.length || !threads) {
      <div className="flex flex-col items-center justify-center h-full min-h-screen p-6">
        <Loader2 className="h-8 w-8 animate-spin text-gray-500" />
      </div>
  }

  return (
    <ChatSession
      key={chatId} 
      chatId={chatId}
      idToken={props.idToken}
      threads={threads as Thread[]}
      onNewThread={handleNewThread}
      onThreadSelect={handleSelectThread}
      onThreadTitleChange={handleThreadTitleChange}
      onThreadDelete={handleDeleteThread}
    />
  );
}