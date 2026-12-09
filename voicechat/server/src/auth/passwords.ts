import { hash, verify } from '@node-rs/argon2';

// @node-rs/argon2 uses Argon2id by default (the tests check the stored hash says so).
// These are OWASP's recommended minimum parameters: 19 MiB memory, 2 passes, 1 lane.
const options = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, options);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

// Used when a username does not exist, so a failed login takes as long either way
// and does not reveal which usernames are taken.
let dummyHash: Promise<string> | undefined;
export async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= hashPassword('not-a-real-password');
  await verifyPassword(await dummyHash, password);
}
