import fs from 'node:fs';
import path from 'node:path';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './config';
import type { Db } from './db/connection';
import { findSessionUser } from './db/sessions';
import { HttpError, SESSION_COOKIE, isSameOrigin } from './http';
import { createLiveKitGateway, type LiveKitGateway } from './livekit/gateway';
import { Hub } from './realtime/hub';
import { VoicePresence } from './realtime/voicePresence';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { roomRoutes } from './routes/rooms';
import { voiceRoutes } from './routes/voice';

export interface RateLimit {
  max: number;
  timeWindow: number;
}

export interface AppDeps {
  config: Config;
  db: Db;
  /** Limits for login, signup and invite checks (per IP). */
  authRateLimit?: RateLimit;
  /** LiveKit's server API. Defaults to the real one from the config; tests pass a fake. */
  livekit?: LiveKitGateway;
  /** Poll LiveKit for voice presence in the background (off in tests). */
  syncVoicePresence?: boolean;
  /** Lets tests reach internals such as the voice presence tracker. */
  onContext?: (ctx: AppContext) => void;
  logger?: boolean;
}

export interface AppContext {
  config: Config;
  db: Db;
  authRateLimit: RateLimit;
  hub: Hub;
  voice: VoicePresence;
  /** Called after people lose access to a room (removed, or the room was deleted). */
  onMembershipRevoked(roomId: number, userIds: number[], roomDeleted: boolean): Promise<void>;
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const { config, db } = deps;
  const hub = new Hub({ db, config });
  const voice = new VoicePresence(db, hub, deps.livekit ?? createLiveKitGateway(config));
  hub.setVoicePresence(voice);
  const ctx: AppContext = {
    config,
    db,
    authRateLimit: deps.authRateLimit ?? { max: 10, timeWindow: 60_000 },
    hub,
    voice,
    onMembershipRevoked: (roomId, userIds, roomDeleted) => voice.revoke(roomId, userIds, roomDeleted),
  };
  deps.onContext?.(ctx);

  const app = Fastify({
    logger: deps.logger ? { level: 'info' } : false,
    trustProxy: config.TRUST_PROXY,
    bodyLimit: 64 * 1024,
  });

  await app.register(cookie);
  await app.register(rateLimit, { global: false });
  await app.register(websocket, { options: { maxPayload: 64 * 1024 } });

  app.decorateRequest('user', null);
  app.decorateRequest('sessionToken', null);

  // Every request: refuse cross-site writes, then resolve the session cookie to a user.
  app.addHook('onRequest', async (request) => {
    const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
    if (unsafe && request.url.startsWith('/api/') && !isSameOrigin(request)) {
      throw new HttpError(403, 'bad_origin', 'Cross-site request refused.');
    }
    const token = request.cookies[SESSION_COOKIE];
    if (token) {
      const found = await findSessionUser(db, token, config.SESSION_TTL_DAYS);
      if (found) {
        request.user = found.user;
        request.sessionToken = token;
      }
    }
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) {
      return reply.status(error.status).send({ error: error.code, message: error.message });
    }
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 429) {
      return reply
        .status(429)
        .send({ error: 'rate_limited', message: 'Too many attempts. Wait a minute and try again.' });
    }
    if (status && status >= 400 && status < 500) {
      return reply.status(status).send({ error: 'bad_request', message: (error as Error).message });
    }
    request.log.error(error);
    return reply.status(500).send({ error: 'internal', message: 'Something went wrong on the server.' });
  });

  app.get('/api/health', async () => ({ ok: true }));
  await app.register(authRoutes(ctx));
  await app.register(adminRoutes(ctx));
  await app.register(roomRoutes(ctx));
  await app.register(voiceRoutes(ctx));
  app.addHook('onClose', async () => voice.stop());
  if (deps.syncVoicePresence) voice.start();
  await app.register(async (scope) => ctx.hub.register(scope));

  // In production the server also serves the built web app, with a fallback to index.html for app routes.
  if (config.WEB_DIST && fs.existsSync(path.join(config.WEB_DIST, 'index.html'))) {
    await app.register(fastifyStatic, { root: path.resolve(config.WEB_DIST), wildcard: false });
    app.setNotFoundHandler((request, reply) => {
      if (request.method === 'GET' && !request.url.startsWith('/api/') && !request.url.startsWith('/ws')) {
        return reply.sendFile('index.html');
      }
      return reply.status(404).send({ error: 'not_found', message: 'Not found' });
    });
  } else {
    app.setNotFoundHandler((_request, reply) => reply.status(404).send({ error: 'not_found', message: 'Not found' }));
  }

  return app;
}
