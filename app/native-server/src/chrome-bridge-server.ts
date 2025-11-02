import Fastify, { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { v4 as uuidv4 } from 'uuid';
import websocket, { WebSocket as FastifyWebSocket } from '@fastify/websocket'; // <-- [수정] SocketStream 타입 임포트import { v4 as uuidv4 } from 'uuid';
import { TIMEOUTS, SERVER_CONFIG } from './constant';
import { WebSocket } from 'ws';
import cors from '@fastify/cors'; // 1. @fastify/cors import
import { streamText, convertToModelMessages, UIMessage, stepCountIs } from 'ai';
import { createGoogleGenerativeAI, GoogleGenerativeAIProvider } from '@ai-sdk/google';
import {
  experimental_createMCPClient as createMCPClient,
  experimental_MCPClient as MCPClient,
} from '@ai-sdk/mcp';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { randomUUID } from 'node:crypto';
import fastifyEnv from '@fastify/env'; // [추가] 1. @fastify/env 임포트
// ...

// [추가] 2. FastifyInstance 타입 확장에 config 추가
declare module 'fastify' {
  export interface FastifyInstance {
    config: {
      GOOGLE_API_KEY: string;
    };
  }
}

// NativeMessagingHost에서 가져온 타입
interface PendingRequest {
  resolve: (value: any) => void;
  reject: (reason?: any) => void;
  timeoutId: NodeJS.Timeout;
}

export const CHROME_WS_PORT = 3333;
// --- 타입 정의 (TypeScript) ---
interface ChatRequestBody {
  messages: UIMessage[];
  data?: {
    model?: string;
  };
}
const mcpServerUrl = ('http://127.0.0.1:56889/mcp');

class ChromeBridgeServer {
  private fastify: FastifyInstance;
  public isRunning = false;
  private chromeSocket: FastifyWebSocket | null = null;
  private pendingChromeRequests: Map<string, PendingRequest> = new Map();

  constructor() {
    this.fastify = Fastify({ logger: SERVER_CONFIG.LOGGER_ENABLED });
    this.setupRoutes();
  }

  private async setupRoutes(): Promise<void> {
    await this.fastify.register(fastifyEnv, {
      confKey: 'config', // fastify.config 객체에 설정을 저장
      // .env 파일을 로드하도록 설정 (기본값이 true)
      dotenv: {
        debug: true,
      },
      // 여기에 환경 변수 스키마를 정의합니다. (NestJS의 Joi 스키마와 유사)
      schema: {
        type: 'object',
        required: [ 'GOOGLE_API_KEY' ], // 필수 변수 지정
        properties: {
          GOOGLE_API_KEY: { type: 'string' },
        }
      }
    });

    this.fastify.register(cors, {
      // origin: 'http://your-frontend-domain.com' // 실제 환경에서는 origin을 지정하세요.
      origin: '*', // 개발용 (모든 origin 허용)
    });
    await this.fastify.register(websocket);
    this.fastify.post(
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
            apiKey: this.fastify.config.GOOGLE_API_KEY,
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

          const fastify = this.fastify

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
              this.fastify.log.info('Stream finished successfully.');
              resolve(true);
            });

            // 스트림 중 에러가 발생했을 때
            reply.raw.on('error', (err) => {
              this.fastify.log.error(err, 'Stream error.');
              reject(err);
            });

            // 클라이언트 연결이 비정상적으로 끊겼을 때 (예: 브라우저 닫기)
            reply.raw.on('close', () => {
              this.fastify.log.warn('Stream closed (possibly prematurely).');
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
          this.fastify.log.error(error, 'Error streaming text');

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
            this.fastify.log.info('MCP client closed in finally block.');
          }
        }
      },
    );

    this.fastify.get(
      '/ws/chrome',
      { websocket: true },
      // [수정] 핸들러 시그니처: (connection: SocketStream, req: FastifyRequest)
      (connection: FastifyWebSocket, req: FastifyRequest) => {
        // 실제 WebSocket 객체는 connection.socket 입니다.
        const currentSocket = connection;

        this.fastify.log.info(`WebSocket connection attempt from ${req.ip}`);

        // TODO: 여기에 인증 로직 추가 (예: req.headers['authorization'] 검증)
        // if (!isValidToken(req.headers['authorization'])) {
        //   this.fastify.log.warn(`Unauthorized WebSocket connection attempt from ${req.ip}`);
        //   currentSocket.close(1008, 'Invalid authentication token');
        //   return;
        // }

        // 이전 연결 처리
        if (this.chromeSocket) {
          this.fastify.log.warn('Another extension tried to connect. Closing old connection.');
          if (
            this.chromeSocket.readyState === WebSocket.OPEN ||
            this.chromeSocket.readyState === WebSocket.CONNECTING
          ) {
            this.chromeSocket.close(1013, 'Another extension connected');
          }
        }

        this.fastify.log.info('Chrome Extension connected via WebSocket');
        this.chromeSocket = currentSocket; // 새 WebSocket 객체 저장

        // [수정] connection.socket에 이벤트 리스너 등록
        currentSocket.on('message', (message: Buffer) => {
          this.handleChromeMessage(message.toString());
        });

        currentSocket.on('close', (code: number, reason: Buffer) => {
          this.fastify.log.info(`Chrome Extension WebSocket closed: ${code} ${reason.toString()}`);
          // 현재 저장된 소켓이 닫힌 소켓과 동일한 경우에만 null 처리 및 요청 거부
          if (this.chromeSocket === currentSocket) {
            this.chromeSocket = null;
            this.rejectAllPendingChromeRequests('Chrome Extension disconnected');
          }
        });

        currentSocket.on('error', (error: Error) => {
          this.fastify.log.error(`Chrome Extension WebSocket error: ${error.message}`);
          // 현재 저장된 소켓이 에러난 소켓과 동일한 경우에만 null 처리 및 요청 거부
          if (this.chromeSocket === currentSocket) {
            this.chromeSocket = null;
            this.rejectAllPendingChromeRequests(`Socket error: ${error.message}`);
          }
          // 필요하다면 여기서 currentSocket.terminate() 호출 고려
          if (
            currentSocket.readyState !== WebSocket.CLOSED &&
            currentSocket.readyState !== WebSocket.CLOSING
          ) {
            currentSocket.terminate();
          }
        });

        // 'open' 이벤트는 핸들러가 호출될 때 이미 발생한 후입니다.
        // 연결 성공 로그는 여기서 찍는 것이 맞습니다.
      },
    );
  }
  /**
   * Chrome 확장 프로그램에서 온 메시지 처리
   */
  private handleChromeMessage(messageString: string): void {
    try {
      const message = JSON.parse(messageString);
      this.fastify.log.info(`message check  ${messageString}`);
      if (!message || typeof message !== 'object') {
        this.fastify.log.warn('Invalid message from extension: not an object');
        return;
      }
      if (message.responseToRequestId) {
        const requestId = message.responseToRequestId;
        const pending = this.pendingChromeRequests.get(requestId);

        if (pending) {
          clearTimeout(pending.timeoutId);
          if (message.error) {
            pending.reject(new Error(message.error));
          } else {
            pending.resolve(message.payload);
          }
          this.pendingChromeRequests.delete(requestId);
        } else {
          this.fastify.log.warn(`Received response for unknown requestId: ${requestId}`);
        }
      } else {
        this.fastify.log.info(`Received event from extension: ${message.type || 'unknown'}`);
      }
      if (message.type === 'ping') {
        const requestId = message.responseToRequestId;
        this.sendMessageToExtension({ type: 'pong', responseToRequestId: requestId });
        return;
      }
      // [추가] 클라이언트로부터 Pong 받으면 로그 (선택 사항)
      if (message.type === 'pong') {
        this.fastify.log.info('[WS] Pong received from client.');
        return;
      }
    } catch (error: any) {
      this.fastify.log.error(`Failed to parse message from extension: ${error.stack}`);
    }
  }

  /**
   * Chrome 확장 프로그램에 요청을 보내고 응답 대기
   * (MCP 서버가 이 메서드를 호출할 것입니다)
   */
  public sendRequestToExtensionAndWait(
    messagePayload: any,
    messageType: string = 'request_data',
    timeoutMs: number = TIMEOUTS.DEFAULT_REQUEST_TIMEOUT,
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      // [수정] this.chromeSocket 상태 확인
      if (!this.chromeSocket || this.chromeSocket.readyState !== WebSocket.OPEN) {
        return reject(new Error('Chrome Extension is not connected.'));
      }

      const requestId = uuidv4();

      const timeoutId = setTimeout(() => {
        this.pendingChromeRequests.delete(requestId);
        reject(new Error(`Request timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pendingChromeRequests.set(requestId, { resolve, reject, timeoutId });

      this.sendMessageToExtension({
        type: messageType,
        payload: messagePayload,
        requestId,
      });
    });
  }
  private sendMessageToExtension(message: any): void {
    // [수정] this.chromeSocket 상태 확인
    if (!this.chromeSocket || this.chromeSocket.readyState !== WebSocket.OPEN) {
      this.fastify.log.error('Cannot send message: Chrome Extension not connected.');
      return;
    }
    try {
      this.chromeSocket.send(JSON.stringify(message));
    } catch (error: any) {
      this.fastify.log.error(`Failed to send message to extension: ${error.message}`);
      // 에러 발생 시 해당 소켓을 닫는 것을 고려할 수 있습니다.
      // this.chromeSocket.terminate();
      // this.chromeSocket = null;
      // this.rejectAllPendingChromeRequests(`Failed to send: ${error.message}`);
    }
  }
  private rejectAllPendingChromeRequests(reason: string): void {
    this.pendingChromeRequests.forEach((pending) => {
      clearTimeout(pending.timeoutId);
      pending.reject(new Error(reason));
    });
    this.pendingChromeRequests.clear();
  }

  public async start(): Promise<void> {
    if (this.isRunning) {
      return;
    }
    try {
      await this.fastify.listen({ port: CHROME_WS_PORT, host: SERVER_CONFIG.HOST });
      this.isRunning = true;
      this.fastify.log.info(
        `Chrome Bridge WebSocket server listening on ws://${SERVER_CONFIG.HOST}:${CHROME_WS_PORT}/ws/chrome`,
      );
      console.log(
        `[INFO] Chrome Bridge WebSocket server listening on ws://${SERVER_CONFIG.HOST}:${CHROME_WS_PORT}/ws/chrome`,
      );
    } catch (err) {
      this.isRunning = false;
      this.fastify.log.error(`Chrome Bridge start error: ${err}`);
      throw err;
    }
  }

  public async stop(): Promise<void> {
    if (!this.isRunning) {
      return;
    }
    try {
      await this.fastify.close();
      this.isRunning = false;
    } catch (err) {
      this.isRunning = false;
      throw err;
    }
  }
}

// 싱글턴 인스턴스 생성
const chromeBridgeServer = new ChromeBridgeServer();
export default chromeBridgeServer;
