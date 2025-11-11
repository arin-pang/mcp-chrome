import { AssistantRuntimeProvider } from '@assistant-ui/react';
import { useChatRuntime } from '@assistant-ui/react-ai-sdk';
import { DefaultChatTransport, UIMessage } from 'ai';
import { Shadcn } from '@/components/shadcn/Shadcn';
import { saveChat, Thread } from '@/utils/chat-store';
import { ThreadCategory } from '@/components/assistant-ui/categorized-thread-list';

type ChatRuntimeProps = {
  userHosts: ThreadCategory[];
  chatId: string;
  idToken: string;
  initialMessages: UIMessage[];
  onNewThread: () => void;
  onThreadSelect: (id: string) => void;
  onThreadTitleChange: (id: string, newTitle: string) => void;
  onThreadDelete: (id: string) => void;
  onClickSettings: () => void;
};

export function ChatRuntime({
  userHosts,
  chatId,
  idToken,
  initialMessages,
  ...handlers
}: ChatRuntimeProps) {
  
  const runtime = useChatRuntime({
    transport: new DefaultChatTransport({
      api: 'http://localhost:3333/api/chat',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    }),
    id: chatId,
    messages: initialMessages,
    onFinish: ({ messages }) => {
      if (messages && messages.length > 0) {
        saveChat({ chatId, messages });
      }
    },
  });

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <Shadcn
        categories={userHosts}
        activeThreadId={chatId}
        onNewThread={handlers.onNewThread}
        onThreadSelect={handlers.onThreadSelect}
        onThreadTitleChange={handlers.onThreadTitleChange}
        onThreadDelete={handlers.onThreadDelete}
        onClickSettings={handlers.onClickSettings}
      />
    </AssistantRuntimeProvider>
  );
}