import { parseArgs } from 'node:util';
import { inviteLink } from './bootstrap';
import { loadConfig } from './config';
import { openDatabase } from './db/connection';
import { createInvite } from './db/invites';

const usage = `Usage:
  create-invite [--hours 72] [--uses 1] [--admin]   Print a new invite link.

In Docker:  docker compose exec server node server/dist/cli.js create-invite --admin
Locally:    npm run cli -w server -- create-invite`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      hours: { type: 'string', default: '72' },
      uses: { type: 'string', default: '1' },
      admin: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  });
  const command = positionals[0];
  if (values.help || command !== 'create-invite') {
    console.log(usage);
    process.exit(command ? 1 : 0);
  }

  const hours = Number(values.hours);
  const uses = Number(values.uses);
  if (!Number.isInteger(hours) || hours < 1 || hours > 720) throw new Error('--hours must be between 1 and 720');
  if (!Number.isInteger(uses) || uses < 1 || uses > 50) throw new Error('--uses must be between 1 and 50');

  const config = loadConfig();
  const db = await openDatabase(config.DATABASE_PATH);
  const { code } = await createInvite(db, {
    createdBy: null,
    expiresInHours: hours,
    maxUses: uses,
    grantsAdmin: values.admin,
  });
  await db.destroy();
  console.log(
    `${values.admin ? 'Admin invite' : 'Invite'} (expires in ${hours} h, ${uses} use${uses === 1 ? '' : 's'}):\n${inviteLink(config, code)}`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
