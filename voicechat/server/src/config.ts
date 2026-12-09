import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  /** Where the SQLite file lives. */
  DATABASE_PATH: z.string().default('./data/voicechat.db'),

  /** The address people open in their browser. Only used for links printed by the server and CLI. */
  PUBLIC_URL: z.string().url().default('http://localhost:8080'),

  /** Set to true when running behind a reverse proxy that sets X-Forwarded-* headers. */
  TRUST_PROXY: bool.default(false),

  /** Built web app to serve. Leave empty in development, where Vite serves it. */
  WEB_DIST: z.string().optional(),

  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),

  LIVEKIT_API_KEY: z.string().min(3, 'LIVEKIT_API_KEY is required'),
  LIVEKIT_API_SECRET: z.string().min(32, 'LIVEKIT_API_SECRET must be at least 32 characters'),
  /** How this server reaches LiveKit's API (inside Docker: http://livekit:7880). */
  LIVEKIT_API_URL: z.string().url().default('http://localhost:7880'),
  /**
   * How browsers reach LiveKit. If empty, the server answers with ws(s)://<host the page was loaded from>:LIVEKIT_PUBLIC_PORT,
   * which works for localhost and for other devices on your network without extra settings.
   */
  LIVEKIT_PUBLIC_URL: z.string().optional(),
  LIVEKIT_PUBLIC_PORT: z.coerce.number().int().default(7880),
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // Treat empty strings in .env as "not set".
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ''));
  const parsed = envSchema.safeParse(cleaned);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid configuration. Check your .env file (see .env.example):\n${problems}`);
  }
  return parsed.data;
}
