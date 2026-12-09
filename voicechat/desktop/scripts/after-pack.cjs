// macOS: sign the app "ad hoc" (no Apple certificate). Apple Silicon refuses to run unsigned code,
// including the bundled LiveKit server, so sign that first and then the whole app.
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;
  const app = join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  const sign = (target, deep) =>
    execFileSync('codesign', ['--force', ...(deep ? ['--deep'] : []), '--sign', '-', target], { stdio: 'inherit' });
  sign(join(app, 'Contents', 'Resources', 'livekit', 'livekit-server'), false);
  sign(app, true);
};
