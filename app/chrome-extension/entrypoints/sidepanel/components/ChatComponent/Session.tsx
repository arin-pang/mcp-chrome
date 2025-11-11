import { UIMessage } from 'ai';
import { loadChat, Thread } from '@/utils/chat-store';
import { useState, useEffect } from 'react';
import { ChatRuntime } from './Runtime';
import { Loader2 } from 'lucide-react';
import { ThreadCategory } from '@/components/assistant-ui/categorized-thread-list';

type ChatSessionProps = {
  userHosts: ThreadCategory[];
  chatId: string;
  idToken: string;
  onNewThread: () => void;
  onThreadSelect: (id: string) => void;
  onThreadTitleChange: (id: string, newTitle: string) => void;
  onThreadDelete: (id: string) => void;
  onClickSettings: () => void;
};

export function ChatSession({ chatId, ...props }: ChatSessionProps) {
  const [messages, setMessages] = useState<UIMessage[] | null>(null);

  useEffect(() => {
    (async () => {
      setMessages(null);
      const loadedMessages = await loadChat(chatId);
      setMessages(loadedMessages);
    })();
  }, [chatId]);

  if (messages === null) {
     return <div className="flex flex-col items-center justify-center h-full min-h-screen p-6">
        <Loader2 className="h-8 w-8 animate-spin text-gray-500" />
      </div>
  }

  return (
    <ChatRuntime
      {...props}
      chatId={chatId}
      initialMessages={messages}
    />
  );
}