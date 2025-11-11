import {
  createChat,
  deleteChat,
  loadThreadList,
  parseUserAgent,
  Thread,
  updateThreadTitle,
} from '@/utils/chat-store';
import { useState, useEffect } from 'react';
import { ChatSession } from './Session';
import { Loader2 } from 'lucide-react';
import { ThreadCategory } from '@/components/assistant-ui/categorized-thread-list';
import { createSha256Hash } from '@/lib/utils';
import Bowser from "bowser"; // 'bowser'를 임포트합니다.
import { useAuth } from '../../hooks/useAuth';

export function ChatComponent(props: { idToken: string }) {

  const { logout } = useAuth();
  const [userHosts, setUserHosts] = useState<ThreadCategory[]>([]);
  const [chatId, setChatId] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  const setThreads = useCallback((threads: Thread[]) => {
    setUserHosts((userHosts) => {
      userHosts[0] = {
        ...userHosts[0],
        threads,
      }
      return userHosts.filter(() => true);
    });
  }, [setUserHosts]);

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

  const handleClickSettings = () => {
    logout();
  }

  useEffect(() => {

    (async () => {
      const ua = parseUserAgent(window.navigator.userAgent);
      if (!userHosts?.length) {
        setUserHosts([{
          id: await createSha256Hash(props.idToken),
          name: `${ua.osName} // ${ua.browserName} ${ua.browserVersion}`,
          threads: [],
        }]);
      }

      setIsLoading(true);
      let loadedThreads = await loadThreadList();
      if (!loadedThreads.length) {
        const newId = await createChat();
        loadedThreads = await loadThreadList();
        setThreads(loadedThreads);
        setChatId(newId);
      } else {
        setThreads(loadedThreads);
        setChatId(loadedThreads[0].id);
      }
      setIsLoading(false);
    })();
  }, []);

  if (!props.idToken?.length || isLoading || !chatId?.length || !userHosts.length) {
      <div className="flex flex-col items-center justify-center h-full min-h-screen p-6">
        <Loader2 className="h-8 w-8 animate-spin text-gray-500" />
      </div>
  }

  return (
    <ChatSession
      userHosts={userHosts}
      key={chatId} 
      chatId={chatId}
      idToken={props.idToken}
      onNewThread={handleNewThread}
      onThreadSelect={handleSelectThread}
      onThreadTitleChange={handleThreadTitleChange}
      onThreadDelete={handleDeleteThread}
      onClickSettings={handleClickSettings}
    />
  );
}
