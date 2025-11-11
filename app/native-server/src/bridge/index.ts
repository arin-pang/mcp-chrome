import Fastify, { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { v4 as uuidv4 } from 'uuid';
import websocket, { WebSocket as FastifyWebSocket } from '@fastify/websocket'; // <-- [수정] SocketStream 타입 임포트import { v4 as uuidv4 } from 'uuid';
import { TIMEOUTS, SERVER_CONFIG } from '../constant';
import { WebSocket } from 'ws';
import cors from '@fastify/cors'; // 1. @fastify/cors import

import fastifyEnv from '@fastify/env'; // [추가] 1. @fastify/env 임포트
import { addAuthDecorator, addJwtVerifier } from '../auth';
import { setupChatRoute } from './chat-route';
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

class ChromeBridgeServer {
  private fastify: FastifyInstance;
  // [수정] 3. 단일 소켓에서 Map<sid, socket>으로 변경
  private clientSockets: Map<string, FastifyWebSocket> = new Map();
  private isRunning = false;
  // [수정] 4. 보류 중인 요청도 sid별로 관리
  private pendingRequestsBySid: Map<string, Map<string, PendingRequest>> = new Map();

  constructor() {
    this.fastify = Fastify({ logger: SERVER_CONFIG.LOGGER_ENABLED, bodyLimit: 1024 * 1024 * 1024 });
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

    await addJwtVerifier(this.fastify);
    addAuthDecorator(this.fastify);

    this.fastify.register(cors, {
      // origin: 'http://your-frontend-domain.com' // 실제 환경에서는 origin을 지정하세요.
      origin: '*', // 개발용 (모든 origin 허용)
    });

    setupChatRoute(this.fastify);

    await this.fastify.register(websocket);

    this.fastify.get(
      '/ws/chrome',
      {  onRequest: [this.fastify.authenticate], websocket: true },
      // [수정] 핸들러 시그니처: (connection: SocketStream, req: FastifyRequest)
      (connection: FastifyWebSocket, req: FastifyRequest) => {
        const currentSocket = connection;

        // [수정] 6. JWT에서 sid 추출
        // req.user는 preHandler(authenticate)에 의해 채워집니다.
        const sid = req.user?.sid;
         this.fastify.log.info(`req check ${JSON.stringify(req.user)}`);

        if (!sid) {
          this.fastify.log.warn(`WebSocket connection failed: No 'sid' found in JWT.`);
          // currentSocket.close(1008, 'Invalid authentication token (no sid)');
          return;
        }

        this.fastify.log.info(`WebSocket connection attempt for sid: ${sid}`);  
// [수정] 7. 기존 'this.chromeSocket' 로직을 'sid' 기반 Map 로직으로 변경
        const oldSocket = this.clientSockets.get(sid);
        if (oldSocket) {
          this.fastify.log.warn(`sid ${sid} tried to connect again. Closing old connection.`);
          if (
            oldSocket.readyState === WebSocket.OPEN ||
            oldSocket.readyState === WebSocket.CONNECTING
          ) {
            oldSocket.close(1013, `New connection for sid ${sid} established`);
          }
          // 이전 보류 중인 요청들을 거부합니다.
          this.rejectPendingRequestsForSid(sid, 'New connection established');
        }

        this.fastify.log.info(`Chrome Extension connected for sid: ${sid}`);
        this.clientSockets.set(sid, currentSocket); // [수정] 8. sid를 키로 소켓 저장
        this.pendingRequestsBySid.set(sid, new Map()); // [수정] 9. sid별 요청 맵 초기화
        
        // [수정] connection.socket에 이벤트 리스너 등록
        currentSocket.on('message', (message: Buffer) => {
          // [수정] 10. 메시지 핸들러에 sid 전달
          this.handleChromeMessage(currentSocket, sid, message.toString());
        });

        currentSocket.on('close', (code: number, reason: Buffer) => {
          this.fastify.log.info(`WebSocket closed for sid: ${sid} (${code} ${reason.toString()})`);          // 현재 저장된 소켓이 닫힌 소켓과 동일한 경우에만 null 처리 및 요청 거부
          // [수정] 11. 현재 맵에 저장된 소켓과 닫힌 소켓이 동일한지 확인
          const currentActiveSocket = this.clientSockets.get(sid);
          if (currentActiveSocket === currentSocket) {
            this.clientSockets.delete(sid);
            this.pendingRequestsBySid.delete(sid);
            this.rejectPendingRequestsForSid(sid, 'Chrome Extension disconnected');
          }
        });

        currentSocket.on('error', (error: Error) => {
          this.fastify.log.error(`WebSocket error for sid: ${sid} (${error.message})`);
          const currentActiveSocket = this.clientSockets.get(sid);
          if (currentActiveSocket === currentSocket) {
            this.clientSockets.delete(sid);
            this.pendingRequestsBySid.delete(sid);
            this.rejectPendingRequestsForSid(sid, `Socket error: ${error.message}`);
          }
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
  private handleChromeMessage(socket: WebSocket, sid: string, messageString: string): void {
    try {
      const message = JSON.parse(messageString);
      this.fastify.log.info(`message check  ${messageString}`);
      if (!message || typeof message !== 'object') {
        this.fastify.log.warn('Invalid message from extension: not an object');
        return;
      }
      if (message.responseToRequestId) {
        const requestId = message.responseToRequestId;
        
        // [수정] 13. sid에 해당하는 요청 맵을 가져옴
        const pendingRequests = this.pendingRequestsBySid.get(sid);
        const pending = pendingRequests?.get(requestId);

        if (pending) {
          clearTimeout(pending.timeoutId);
          if (message.error) {
            pending.reject(new Error(message.error));
          } else {
            pending.resolve(message.payload);
          }
          pendingRequests?.delete(requestId); // [수정] 14. sid 맵에서 제거
        } else {
          this.fastify.log.warn(`Received response for unknown requestId: ${requestId} (sid: ${sid})`);
        }
      } else {
        this.fastify.log.info(`Received event from extension: ${message.type || 'unknown'}`);
      }
      if (message.type === 'ping') {
        const requestId = message.responseToRequestId;
        this.sendMessageToExtension(socket, { type: 'pong', responseToRequestId: requestId });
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
    sid: string, // <-- 추가됨
    messagePayload: any,
    messageType: string = 'request_data',
    timeoutMs: number = TIMEOUTS.DEFAULT_REQUEST_TIMEOUT,
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      // [수정] 16. sid로 특정 소켓을 찾음
      const socket = this.clientSockets.get(sid);
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        return reject(new Error(`Chrome Extension is not connected (sid: ${sid}).`));
      }

      const requestId = uuidv4();

      // [수정] 17. sid에 해당하는 요청 맵을 가져옴
      const pendingRequests = this.pendingRequestsBySid.get(sid);
      if (!pendingRequests) {
        // 이 경우는 소켓은 연결됐으나 맵이 초기화되기 전 (거의 불가능)
        return reject(new Error(`Internal error: Pending request map not found for sid: ${sid}`));
      }

      const timeoutId = setTimeout(() => {
        pendingRequests.delete(requestId);
        reject(new Error(`Request timed out (sid: ${sid}, requestId: ${requestId})`));
      }, timeoutMs);

      pendingRequests.set(requestId, { resolve, reject, timeoutId }); // [수정] 18.

      // [수정] 19. sendMessageToExtension에 특정 소켓 전달
      this.sendMessageToExtension(socket, {
        type: messageType,
        payload: messagePayload,
        requestId,
      });
    });
  }
private sendMessageToExtension(socket: FastifyWebSocket, message: any): void {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      this.fastify.log.error('Cannot send message: Target WebSocket not connected or invalid.');
      return;
    }
    try {
      socket.send(JSON.stringify(message));
    } catch (error: any) {
      this.fastify.log.error(`Failed to send message to extension: ${error.message}`);
      // 에러 발생 시 해당 소켓을 닫는 것을 고려할 수 있습니다.
      // this.chromeSocket.terminate();
      // this.chromeSocket = null;
      // this.rejectAllPendingChromeRequests(`Failed to send: ${error.message}`);
    }
  }
private rejectPendingRequestsForSid(sid: string, reason: string): void {
    const pendingRequests = this.pendingRequestsBySid.get(sid);
    if (!pendingRequests) {
      return;
    }
    
    pendingRequests.forEach((pending) => {
      clearTimeout(pending.timeoutId);
      pending.reject(new Error(reason));
    });
    pendingRequests.clear(); // 맵 자체를 비움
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
