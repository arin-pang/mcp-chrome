import { AssistantRuntimeProvider } from "@assistant-ui/react";
import { useChatRuntime } from "@assistant-ui/react-ai-sdk";
import { DefaultChatTransport } from "ai";
import { ThreadList } from "@/components/thread-list";
import { Thread } from "@/components/thread";

export function ChatComponent() {

  // const { accessToken } = useAuth();

  const runtime = useChatRuntime({
  transport: new DefaultChatTransport({
    api: 'http://localhost:3333/api/chat',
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
  )
}
