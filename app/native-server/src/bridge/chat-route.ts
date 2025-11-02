import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { createGoogleGenerativeAI, GoogleGenerativeAIProvider } from '@ai-sdk/google';
import {
  experimental_createMCPClient as createMCPClient,
  experimental_MCPClient as MCPClient,
} from '@ai-sdk/mcp';
import { streamText, convertToModelMessages, UIMessage, stepCountIs } from 'ai';

// --- 타입 정의 (TypeScript) ---
interface ChatRequestBody {
  messages: UIMessage[];
  data?: {
    model?: string;
  };
}
const mcpServerUrl = ('http://127.0.0.1:56889/mcp');

export const setupChatRoute = (fastify: FastifyInstance) => {
    fastify.post(
      '/api/chat',
      async (request: FastifyRequest<{ Body: ChatRequestBody }>, reply: FastifyReply) => {
        let mcpClient: MCPClient | null = null;
        try {
          const { messages, data } = request.body;
          const authToken = request?.headers?.['authorization']?.substring(7)

          // https://ai-sdk.dev/docs/ai-sdk-core/mcp-tools
          // mcpClient = await createMCPClient({
          //   transport: new StreamableHTTPClientTransport(mcpServerUrl, {
          //     // 세션ID는 MCP 서버에서 생성해서 리턴
          //     // [수정] headers 객체를 추가하여 Bearer 토큰을 전달합니다.
          //     // headers: {
          //     //   'Authorization': `Bearer ${myAuthToken}`
          //     // }
          //   }),
            
          // });

          const google = createGoogleGenerativeAI({
            apiKey: fastify.config.GOOGLE_API_KEY,
          });
          mcpClient = await createMCPClient({
            transport: {
              type: 'http',
              url: mcpServerUrl,
              headers: {
                'Authorization': `Bearer ${authToken}`
              }
            },
          });

          const tools = await mcpClient.tools();

          // this.fastify.log.info(`tools information ${JSON.stringify(tools)}`)

          // 클라이언트에서 보낸 model 값을 꺼냅니다.
          // (원본 코드에서는 주석 처리되어 있었으나, data?.model 로직은 그대로 둡니다.)
          // const modelId = data?.model || 'gemini-1.5-pro'; // 'gemini-1.5-pro'가 기본값

          const result = streamText({
            model: google('gemini-2.5-flash'), // 원본 코드의 'gemini-2.5-pro'를 따름 (오타일 수 있음)
            tools,
            messages: convertToModelMessages(messages),
            stopWhen: stepCountIs(200), // stop after a maximum of 5 steps if tools were called
            onStepFinish({ text, toolCalls, toolResults, finishReason, usage }) {
              fastify.log.info(`
                //////////////////////////////////////////////////
                ${text}
              toolCalls // ${JSON.stringify(toolCalls)}
              toolResults // ${JSON.stringify(toolResults)}
              finishReason // ${JSON.stringify(finishReason)}
              usage // ${JSON.stringify(usage)}
              //////////////////////////////////////////////
              `)
              // your own logic, e.g. for saving the chat history or recording usage
            },
          });

          // [!!!] 스트림 완료를 기다리는 Promise를 생성합니다.
          const streamFinished = new Promise((resolve, reject) => {
            // 스트림이 성공적으로 완료되었을 때
            reply.raw.on('finish', () => {
              fastify.log.info('Stream finished successfully.');
              resolve(true);
            });

            // 스트림 중 에러가 발생했을 때
            reply.raw.on('error', (err) => {
              fastify.log.error(err, 'Stream error.');
              reject(err);
            });

            // 클라이언트 연결이 비정상적으로 끊겼을 때 (예: 브라우저 닫기)
            reply.raw.on('close', () => {
              fastify.log.warn('Stream closed (possibly prematurely).');
              resolve(true); // 이 경우도 '완료'로 간주하여 mcpClient를 닫도록 합니다.
            });
          });

          // 스트림 파이핑을 시작합니다 (await 없음)
          result.pipeUIMessageStreamToResponse(reply.raw);

          // [!!!] 스트림이 완료(finish/error/close)될 때까지 여기서 await합니다.
          await streamFinished;

          // --- [핵심] Express의 'res' 대신 Fastify의 'reply.raw' 사용 ---
          // Vercel AI SDK는 Node.js의 기본 'res' 객체가 필요합니다.
          // Fastify에서는 'reply.raw'를 통해 접근할 수 있습니다.
          // result.pipeUIMessageStreamToResponse(reply.raw);

          // Fastify가 응답을 직접 처리하지 않도록 합니다.
          // pipeUIMessageStreamToResponse가 스트리밍을 완료합니다.
          // (주의: Fastify v4+ 에서는 reply.hijack()을 명시적으로 사용할 수도 있으나,
          // .raw에 직접 파이핑하는 경우 보통 추가 작업이 필요 없습니다.)
        } catch (error) {
          fastify.log.error(error, 'Error streaming text');

          // [중요] 스트림이 시작되기 전에 에러가 발생한 경우에만
          // reply.send()를 호출할 수 있습니다. (스트리밍 중 에러는 이미 헤더가 전송됨)
          if (!reply.raw.headersSent) {
            reply.status(500).send({ error: '스트리밍 중 오류가 발생했습니다.' });
          }
        } finally {
          // [!!!] 스트림이 성공적으로 끝나든, 에러로 중단되든
          // 항상 MCP 클라이언트를 닫아 리소스를 정리합니다.
          if (mcpClient) {
            await mcpClient.close();
            fastify.log.info('MCP client closed in finally block.');
          }
        }
      },
    );
}