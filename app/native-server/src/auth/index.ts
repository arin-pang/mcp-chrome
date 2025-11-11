import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fastifyJwt, { TokenOrHeader } from '@fastify/jwt';
import buildGetJwks, { GetJwks } from 'get-jwks';
import { createHash } from 'node:crypto';

export const addAuthDecorator = (fastify: FastifyInstance) => {
  fastify.decorate('authenticate', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      // 토큰을 자동으로 검증하고 request.user에 payload를 채웁니다.
      await request.jwtVerify();

    } catch (err: any) {
      // 토큰이 유효하지 않으면 401 에러 응답
      reply.code(401).send({ error: `Unauthorized: ${err?.message}` });
    }
  });
};

interface RequestWithAuth extends FastifyRequest {
  rawToken?: string;
}

export const addJwtVerifier = async (fastify: FastifyInstance) => {
  const getJwks = buildGetJwks();
  // [수정] 3. @fastify/jwt 플러그인을 등록합니다.
  await fastify.register(fastifyJwt, {
    decode: { complete: true },
    secret: (request: FastifyRequest, token: TokenOrHeader) => {
      const {
        header: { kid, alg },
        payload: { iss },
      } = token;
      return getJwks.getPublicKey({ kid, domain: iss, alg });
    },
    verify: {
        // [수정] 4. 토큰을 찾는 위치를 커스터마이징합니다.
        extractToken: (request: FastifyRequest) => {
        // 1순위: 표준 Authorization 헤더 (Bearer 토큰) 확인
        if (request.headers.authorization) {
            // 'Bearer ' 접두사를 제거하고 반환
            const rawToken = request.headers.authorization.replace(/^Bearer\s/, '');
            return rawToken;
        }

        // 2순위: 'token' 쿼리 파라미터 확인 (WebSocket용)
        if (request.query && typeof request.query === 'object' && 'token' in request.query) {
            const rawToken = (request.query as { token: string }).token;
            return rawToken;
        }

        // 토큰을 찾지 못함
        return '';
        },
    },
    // Bearer 토큰 파싱 설정
    formatUser: (payload: any) => {
      // request.user 객체에 payload 전체를 저장합니다.
      return payload;
    },
  });

  fastify.addHook('preHandler', (request: RequestWithAuth, reply, done) => {
    
    // 1. @fastify/jwt 인증이 성공해서 request.user 객체가 생성되었는지 확인
    if (request.user) {
      let rawToken: string | undefined;

      // 2. [핵심] extractToken과 동일한 로직으로 토큰을 *다시* 찾음
      if (request.headers.authorization) {
        rawToken = request.headers.authorization.replace(/^Bearer\s/, '');
      } else if (request.query && typeof request.query === 'object' && 'token' in request.query) {
        rawToken = (request.query as { token: string }).token;
      }

      // 3. 토큰을 찾았으면 sid를 생성하여 request.user에 주입
      if (rawToken) {
        try {
          const sid = createSha256Hash(rawToken);
          
          // request.user 객체에 직접 sid 추가
          request.user.sid = sid;

        } catch (err) {
          fastify.log.error(err, 'Failed to hash token for SID');
          return reply.status(500).send({ error: 'Error processing session' });
        }
      }
    }
    // 다음 핸들러(라우트)로 이동
    done();
  });
};

function createSha256Hash(message: string): string {
  const hash = createHash('sha256');
  // .update(string)은 기본적으로 'utf8' 인코딩을 사용
  hash.update(message); 
  const hashHex = hash.digest('hex');
  return hashHex;
}
