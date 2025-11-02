import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fastifyJwt, { TokenOrHeader } from '@fastify/jwt';
import buildGetJwks, { GetJwks } from 'get-jwks';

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
            return request.headers.authorization.replace(/^Bearer\s/, '');
        }

        // 2순위: 'token' 쿼리 파라미터 확인 (WebSocket용)
        if (request.query && typeof request.query === 'object' && 'token' in request.query) {
            return (request.query as { token: string }).token;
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
};
