import { AssistantRuntime, AssistantRuntimeProvider } from '@assistant-ui/react';
import { useChatRuntime } from '@assistant-ui/react-ai-sdk';
import { DefaultChatTransport } from 'ai';
import { ThreadList } from '@/components/thread-list';
import { Thread } from '@/components/thread';
import { useAuth } from '../hooks/useAuth';

export function ChatComponent(props: {
  idToken: string
}) {

  const runtime = useChatRuntime({
    transport: new DefaultChatTransport({
      api: 'http://localhost:3333/api/chat',
      headers: {
        Authorization: `Bearer ${props.idToken}`,
      },
    }),
  });

  return (
    <>
        <AssistantRuntimeProvider runtime={runtime}>
          <div>
            <ThreadList />
            <Thread />
          </div>
        </AssistantRuntimeProvider>
    </>
  );
}
