import Fastify, { FastifyInstance, FastifyRequest, FastifyReply, preHandlerAsyncHookHandler } from 'fastify';
import cors from '@fastify/cors';
import {
  NATIVE_SERVER_PORT,
  TIMEOUTS,
  SERVER_CONFIG,
  HTTP_STATUS,
  ERROR_MESSAGES,
} from '../constant';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { randomUUID } from 'node:crypto';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { getMcpServer } from '../mcp/mcp-server';
import fastifyJwt, { FastifyJwtNamespace, TokenOrHeader } from '@fastify/jwt'; // [수정] 1. @fastify/jwt 임포트
import buildGetJwks, { GetJwks } from 'get-jwks';

// declare module 'fastify' {
//   interface FastifyInstance extends
//   FastifyJwtNamespace<{
//     jwtDecode: 'securityJwtDecode',
//     jwtSign: 'securityJwtSign',
//     jwtVerify: 'securityJwtVerify',
//   }> { }
// }
declare module 'fastify' {
  export interface FastifyInstance {
    // 우리가 "authenticate"라는 이름으로 decorate한 핸들러의 타입입니다.
    authenticate: preHandlerAsyncHookHandler;
    user: {
      sid: string;
    }
  }
  interface FastifyJWT {
  }
}
declare module '@fastify/jwt' {
  interface FastifyJWT {
    // 1. payload: JWT 토큰 생성(sign) 시 사용하는 데이터의 타입
    payload: { 
      sid: string;
      // ...만약 JWT에 다른 속성을 넣었다면 여기에 추가...
    };
    
    // 2. user: 여기가 request.user 객체의 타입을 정의하는 부분입니다.
    //    request.jwtVerify()가 성공하면, 'payload'의 내용이
    //    이 'user' 객체로 복사됩니다. (보통 payload와 동일하게 설정)
    user: {
      sid: string;
      // ...payload와 동일하게 추가...
    };
  }
}
// Define request body type (if data needs to be retrieved from HTTP requests)
interface ExtensionRequestPayload {
  data?: any; // Data you want to pass to the extension
}

export class Server {
  private fastify: FastifyInstance;
  public isRunning = false; // Changed to public or provide a getter
  private transportsMap: Map<string, StreamableHTTPServerTransport | SSEServerTransport> =
    new Map();
  private getJwks: GetJwks

  constructor() {
    this.fastify = Fastify({ logger: SERVER_CONFIG.LOGGER_ENABLED });
    this.getJwks = buildGetJwks();
    // await this.setupPlugins();
    // await this.setupRoutes();
  }

  public async init(): Promise<void> {
    // [추가] 2. 플러그인(과 데코레이터)이 로드될 때까지 기다립니다.
    await this.setupPlugins();
    
    // [추가] 3. 플러그인이 로드된 후에 라우트를 설정합니다.
    this.setupRoutes();
  }

  private async setupPlugins(): Promise<void> {
    await this.fastify.register(cors, {
      origin: SERVER_CONFIG.CORS_ORIGIN,
    });
    // [수정] 3. @fastify/jwt 플러그인을 등록합니다.
    await this.fastify.register(fastifyJwt, {
        decode: { complete: true },
        secret: (request: FastifyRequest, token: TokenOrHeader) => {
          const { header: { kid, alg }, payload: { iss } } = token
          return this.getJwks.getPublicKey({ kid, domain: iss, alg })
        },
      // Bearer 토큰 파싱 설정
      formatUser: (payload: any) => {
        // request.user 객체에 payload 전체를 저장합니다.
        return payload; 
      },
    });

    // [수정] 4. 인증을 위한 데코레이터(헬퍼 함수)를 등록합니다.
    //    이 함수가 라우트에서 preHandler로 사용됩니다.
    this.fastify.decorate("authenticate", async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        // 토큰을 자동으로 검증하고 request.user에 payload를 채웁니다.
        await request.jwtVerify();
      } catch (err: any) {
        // 토큰이 유효하지 않으면 401 에러 응답
        reply.code(401).send({ error: `Unauthorized: ${err?.message}` });
      }
    });
  }

  private setupRoutes(): void {
    // Compatible with SSE
    this.fastify.get('/sse', async (_, reply) => {
      try {
        // Set SSE headers
        reply.raw.writeHead(HTTP_STATUS.OK, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });

        // Create SSE transport
        const transport = new SSEServerTransport('/messages', reply.raw);
        this.transportsMap.set(transport.sessionId, transport);

        reply.raw.on('close', () => {
          this.transportsMap.delete(transport.sessionId);
        });

        const server = getMcpServer();
        await server.connect(transport);

        // Keep connection open
        reply.raw.write(':\n\n');
      } catch (error) {
        if (!reply.sent) {
          reply.code(HTTP_STATUS.INTERNAL_SERVER_ERROR).send(ERROR_MESSAGES.INTERNAL_SERVER_ERROR);
        }
      }
    });

    // Compatible with SSE
    this.fastify.post('/messages', async (req, reply) => {
      try {
        const { sessionId } = req.query as any;
        const transport = this.transportsMap.get(sessionId) as SSEServerTransport;
        if (!sessionId || !transport) {
          reply.code(HTTP_STATUS.BAD_REQUEST).send('No transport found for sessionId');
          return;
        }

        await transport.handlePostMessage(req.raw, reply.raw, req.body);
      } catch (error) {
        if (!reply.sent) {
          reply.code(HTTP_STATUS.INTERNAL_SERVER_ERROR).send(ERROR_MESSAGES.INTERNAL_SERVER_ERROR);
        }
      }
    });

    // POST /mcp: Handle client-to-server messages
    this.fastify.post('/mcp', { preHandler: [this.fastify.authenticate] }, async (request, reply) => {
      
      // 인증이 통과된 요청만 이 코드에 도달합니다.
      // (선택사항) 토큰의 payload가 필요하면 request.user 객체에서 접근할 수 있습니다.
      // this.fastify.log.info(`Authenticated user: ${request.user.id}`);

      const sessionId = request.headers['mcp-session-id'] as string | undefined;
      let transport: StreamableHTTPServerTransport | undefined = this.transportsMap.get(
        sessionId || '',
      ) as StreamableHTTPServerTransport;
      if (transport) {
        // transport found, do nothing
      } else if (!sessionId && isInitializeRequest(request.body)) {
        const newSessionId = request.user.sid; // Generate session ID
        this.fastify.log.info(`NEW SID: ${newSessionId}`)
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => newSessionId, // Use pre-generated ID
          onsessioninitialized: (initializedSessionId) => {
            // Ensure transport instance exists and session ID matches
            if (transport && initializedSessionId === newSessionId) {
              this.transportsMap.set(initializedSessionId, transport);
            }
          },
        });

        transport.onclose = () => {
          if (transport?.sessionId && this.transportsMap.get(transport.sessionId)) {
            this.transportsMap.delete(transport.sessionId);
          }
        };
        await getMcpServer().connect(transport);
      } else {
        reply.code(HTTP_STATUS.BAD_REQUEST).send({ error: ERROR_MESSAGES.INVALID_MCP_REQUEST });
        return;
      }

      try {
        await transport.handleRequest(request.raw, reply.raw, request.body);
      } catch (error) {
        if (!reply.sent) {
          reply
            .code(HTTP_STATUS.INTERNAL_SERVER_ERROR)
            .send({ error: ERROR_MESSAGES.MCP_REQUEST_PROCESSING_ERROR });
        }
      }
    });

    this.fastify.get('/mcp', async (request, reply) => {
      const sessionId = request.headers['mcp-session-id'] as string | undefined;
      const transport = sessionId
        ? (this.transportsMap.get(sessionId) as StreamableHTTPServerTransport)
        : undefined;
      if (!transport) {
        reply.code(HTTP_STATUS.BAD_REQUEST).send({ error: ERROR_MESSAGES.INVALID_SSE_SESSION });
        return;
      }

      reply.raw.setHeader('Content-Type', 'text/event-stream');
      reply.raw.setHeader('Cache-Control', 'no-cache');
      reply.raw.setHeader('Connection', 'keep-alive');
      reply.raw.flushHeaders(); // Ensure headers are sent immediately

      try {
        // transport.handleRequest will take over the response stream
        await transport.handleRequest(request.raw, reply.raw);
        if (!reply.sent) {
          // If transport didn't send anything (unlikely for SSE initial handshake)
          reply.hijack(); // Prevent Fastify from automatically sending response
        }
      } catch (error) {
        if (!reply.raw.writableEnded) {
          reply.raw.end();
        }
      }

      request.socket.on('close', () => {
        request.log.info(`SSE client disconnected for session: ${sessionId}`);
        // transport's onclose should handle its own cleanup
      });
    });

    this.fastify.delete('/mcp', async (request, reply) => {
      const sessionId = request.headers['mcp-session-id'] as string | undefined;
      const transport = sessionId
        ? (this.transportsMap.get(sessionId) as StreamableHTTPServerTransport)
        : undefined;

      if (!transport) {
        reply.code(HTTP_STATUS.BAD_REQUEST).send({ error: ERROR_MESSAGES.INVALID_SESSION_ID });
        return;
      }

      try {
        await transport.handleRequest(request.raw, reply.raw);
        // Assume transport.handleRequest will send response or transport.onclose will cleanup
        if (!reply.sent) {
          reply.code(HTTP_STATUS.NO_CONTENT).send();
        }
      } catch (error) {
        if (!reply.sent) {
          reply
            .code(HTTP_STATUS.INTERNAL_SERVER_ERROR)
            .send({ error: ERROR_MESSAGES.MCP_SESSION_DELETION_ERROR });
        }
      }
    });
  }

  public async start(
    port = NATIVE_SERVER_PORT,
  ): Promise<void> {

    if (this.isRunning) {
      return;
    }

    try {
      await this.fastify.listen({ port, host: SERVER_CONFIG.HOST });
      this.isRunning = true; // Update running status
      // No need to return, Promise resolves void by default
      this.fastify.log.info(`Server listening on http://${SERVER_CONFIG.HOST}:${port}`);
      console.log(
        `[INFO] Server listening on http://${SERVER_CONFIG.HOST}:${port}`,
      );
    } catch (err) {
      this.isRunning = false; // Startup failed, reset status
      this.fastify.log.error(`Server start error: ${err}`); // 에러 로깅
      // Throw error instead of exiting directly, let caller (possibly NativeHost) handle
      throw err; // or return Promise.reject(err);
      // process.exit(1); // Not recommended to exit directly here
    }
  }

  public async stop(): Promise<void> {
    if (!this.isRunning) {
      return;
    }
    // this.nativeHost = null; // Not recommended to nullify here, association relationship may still be needed
    try {
      await this.fastify.close();
      this.isRunning = false; // Update running status
    } catch (err) {
      // Even if closing fails, mark as not running, but log the error
      this.isRunning = false;
      throw err; // Throw error
    }
  }

  public getInstance(): FastifyInstance {
    return this.fastify;
  }
}

const serverInstance = new Server();
export default serverInstance;
