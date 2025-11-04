import { AssistantRuntimeProvider } from '@assistant-ui/react';
import { useChatRuntime } from '@assistant-ui/react-ai-sdk';
import { DefaultChatTransport, UIMessage } from 'ai';
import { Shadcn } from '@/components/shadcn/Shadcn';
import { saveChat, Thread } from '@/utils/chat-store';

type ChatRuntimeProps = {
  chatId: string;
  idToken: string;
  threads: Thread[];
  initialMessages: UIMessage[];
  onNewThread: () => void;
  onThreadSelect: (id: string) => void;
  onThreadTitleChange: (id: string, newTitle: string) => void;
  onThreadDelete: (id: string) => void;
};

export function ChatRuntime({
  chatId,
  idToken,
  threads,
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
        threads={threads}
        activeThreadId={chatId}
        onNewThread={handlers.onNewThread}
        onThreadSelect={handlers.onThreadSelect}
        onThreadTitleChange={handlers.onThreadTitleChange}
        onThreadDelete={handlers.onThreadDelete}
      />
    </AssistantRuntimeProvider>
  );
}