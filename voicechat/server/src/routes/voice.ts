import type { VoiceTokenResponse } from '@voicechat/shared';
import { voiceIdentity } from '@voicechat/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { TrackSource, WebhookReceiver } from 'livekit-server-sdk';
import { assertMember } from '../access';
import type { AppContext } from '../app';
import { HttpError, parseId, requireUser } from '../http';
import { createVoiceToken } from '../livekit/tokens';

export function voiceRoutes(ctx: AppContext) {
  const { db, config, voice } = ctx;
  const receiver = new WebhookReceiver(config.LIVEKIT_API_KEY, config.LIVEKIT_API_SECRET);

  // Where the browser should find LiveKit: configured, or the same host the page came from.
  const livekitUrl = (request: FastifyRequest) =>
    config.LIVEKIT_PUBLIC_URL ??
    `${request.protocol === 'https' ? 'wss' : 'ws'}://${request.hostname}:${config.LIVEKIT_PUBLIC_PORT}`;

  return async function (app: FastifyInstance) {
    app.post<{ Params: { roomId: string } }>(
      '/api/rooms/:roomId/voice/token',
      async (request): Promise<VoiceTokenResponse> => {
        const user = requireUser(request);
        const roomId = parseId(request.params.roomId);
        await assertMember(db, user, roomId);
        return {
          url: livekitUrl(request),
          token: await createVoiceToken(config, user, roomId),
          identity: voiceIdentity(user.id),
        };
      },
    );

    // LiveKit tells us when people join, leave or share their screen. The request is signed with
    // our API secret (a JWT carrying a hash of the body), so nobody else can fake these events.
    app.addContentTypeParser('application/webhook+json', { parseAs: 'string' }, (_req, body, done) => done(null, body));
    app.post('/api/livekit/webhook', async (request, reply) => {
      let event;
      try {
        event = await receiver.receive(String(request.body ?? ''), request.headers.authorization);
      } catch {
        throw new HttpError(401, 'bad_signature', 'Invalid webhook signature.');
      }
      const roomName = event.room?.name;
      const identity = event.participant?.identity;
      switch (event.event) {
        case 'participant_joined':
          if (identity) await voice.participantJoined(roomName, identity);
          break;
        case 'participant_left':
        case 'participant_connection_aborted':
          if (identity) await voice.participantLeft(roomName, identity);
          break;
        case 'track_published':
        case 'track_unpublished':
          if (identity && event.track?.source === TrackSource.SCREEN_SHARE) {
            await voice.screenShareChanged(roomName, identity, event.track.sid, event.event === 'track_published');
          }
          break;
        case 'room_finished':
          await voice.roomFinished(roomName);
          break;
      }
      return reply.status(200).send({ ok: true });
    });
  };
}
