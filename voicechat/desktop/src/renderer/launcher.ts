/** The start screen (join friends or host) and the hosting status screen. */
import type { HostStatus, LauncherState } from '../shared/ipc';
import { api, h } from './api';

const root = document.getElementById('root')!;
let state: LauncherState;

function page(): 'home' | 'host' {
  return location.hash === '#host' ? 'host' : 'home';
}

function brand() {
  return h(
    'header',
    { className: 'brand' },
    h('div', { className: 'logo', ariaHidden: 'true' }, 'V'),
    h(
      'div',
      {},
      h('h1', {}, 'Voicechat'),
      h('p', { className: 'muted' }, 'Talk, chat and share screens with your friends.'),
    ),
  );
}

function renderHome() {
  const error = new URLSearchParams(location.search).get('error');
  const input = h('input', {
    id: 'invite',
    placeholder: 'http://…/invite/…',
    autocomplete: 'off',
    spellcheck: false,
  });
  input.setAttribute('aria-label', 'Invite link');
  const joinError = h('p', { className: 'error', role: 'alert' });
  const button = h('button', { className: 'primary', type: 'submit', textContent: 'Join' });
  const form = h('form', { className: 'row' }, input, button);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    joinError.textContent = '';
    button.disabled = true;
    button.textContent = 'Connecting…';
    const result = await api.join(input.value);
    if (!result.ok) {
      joinError.textContent = result.error ?? 'That did not work.';
      button.disabled = false;
      button.textContent = 'Join';
    }
  });

  const hosting = state.host.state === 'running' || state.host.state === 'starting';
  const hostButton = h('button', {
    className: 'primary',
    textContent: hosting ? 'Show hosting status' : 'Start hosting',
  });
  hostButton.addEventListener('click', () => {
    if (!hosting) void api.startHosting();
    location.hash = 'host';
  });

  const back =
    state.mode === 'join' && state.server
      ? h(
          'p',
          { className: 'small muted' },
          'Or go back to ',
          link(state.server, () => void api.openApp()),
          '.',
        )
      : null;

  root.replaceChildren(
    h(
      'div',
      { className: 'screen' },
      brand(),
      error ? h('p', { className: 'notice', role: 'alert' }, error) : null,
      h(
        'section',
        { className: 'card' },
        h('h2', {}, 'Join friends'),
        h('p', { className: 'muted' }, 'Paste the invite link a friend sent you.'),
        form,
        joinError,
        back,
      ),
      h(
        'section',
        { className: 'card' },
        h('h2', {}, 'Host on this PC'),
        h(
          'p',
          { className: 'muted' },
          'Run Voicechat for your group on this computer. Friends connect to it while Voicechat is open here.',
        ),
        hostButton,
      ),
      h('p', { className: 'small muted footer' }, `Version ${state.version}`),
    ),
  );
  input.focus();
}

function link(text: string, onClick: () => void) {
  const a = h('a', { href: '#', textContent: text });
  a.addEventListener('click', (e) => {
    e.preventDefault();
    onClick();
  });
  return a;
}

function copyField(value: string, testId: string) {
  const input = h('input', { readOnly: true, value });
  input.dataset.testid = testId;
  const button = h('button', { textContent: 'Copy', type: 'button' });
  button.addEventListener('click', async () => {
    await api.copy(value);
    button.textContent = 'Copied';
    setTimeout(() => (button.textContent = 'Copy'), 1500);
  });
  return h('div', { className: 'row' }, input, button);
}

const STATE_LABEL: Record<HostStatus['state'], string> = {
  stopped: 'Not hosting',
  starting: 'Starting…',
  running: 'Running',
  error: 'Problem',
};

function routerNote(s: HostStatus): HTMLElement {
  const forward = `TCP ${s.ports.tcp.join(', ')} and UDP ${s.ports.udp.join(', ')}`;
  switch (s.router) {
    case 'opened':
      return h(
        'p',
        { className: 'ok small' },
        '✓ Your router opened the ports automatically. Friends anywhere can join.',
      );
    case 'shared-ip':
      return h(
        'p',
        { className: 'notice small' },
        'Your internet provider (or a second router) shares your internet address with other homes, so friends ' +
          'outside your home cannot reach this PC. People on your Wi-Fi can still join. Your provider may give you a ' +
          '"public IPv4 address" if you ask.',
      );
    case 'no-upnp':
      return h(
        'p',
        { className: 'notice small' },
        "Your router didn't open the ports automatically. For friends outside your home, open your router's " +
          `settings and forward ${forward} to this PC (${s.lanIp ?? 'its address'}). Until then only people on ` +
          'your Wi-Fi can join.',
      );
    default:
      return h('p', { className: 'small muted' }, "Couldn't check your router.");
  }
}

function addressChoice(s: HostStatus) {
  const option = (value: 'internet' | 'home', title: string, url: string | undefined, hint: string) => {
    const radio = h('input', { type: 'radio', name: 'address', value, checked: s.inviteAddress === value });
    radio.disabled = !url;
    radio.addEventListener('change', () => {
      if (radio.checked) void api.setInviteAddress(value);
    });
    return h(
      'label',
      { className: `choice${url ? '' : ' disabled'}` },
      radio,
      h(
        'span',
        {},
        h('strong', {}, title),
        h('span', { className: 'small muted' }, url ? ` ${url}` : ' (not available)'),
        h('br'),
        h('span', { className: 'small muted' }, hint),
      ),
    );
  };
  return h(
    'section',
    { className: 'card' },
    h('h2', {}, 'Who can join'),
    option('internet', 'Friends anywhere', s.internetUrl, 'Invite links use your internet address.'),
    option('home', 'Only people on my Wi-Fi or network', s.homeUrl, 'Invite links use this PC’s home network address.'),
    routerNote(s),
    h('p', { className: 'small muted' }, 'Changing this restarts the server; anyone in a call reconnects.'),
  );
}

function renderHost() {
  const s = state.host;
  const back = link('← Back', () => (location.hash = 'home'));
  const pill = h('span', { className: `pill ${s.state}` }, STATE_LABEL[s.state]);
  pill.dataset.testid = 'host-state';

  const body: (HTMLElement | null)[] = [];
  if (s.state === 'starting') {
    body.push(h('p', { className: 'muted' }, h('span', { className: 'spinner' }), ` ${s.message ?? 'Starting…'}`));
  }
  if (s.state === 'error' || s.state === 'stopped') {
    if (s.message) body.push(h('p', { className: 'error', role: 'alert' }, s.message));
    const start = h('button', {
      className: 'primary',
      textContent: s.state === 'error' ? 'Try again' : 'Start hosting',
    });
    start.addEventListener('click', () => void api.startHosting());
    body.push(h('div', { className: 'row' }, start));
  }
  if (s.state === 'running') {
    const shareUrl = s.inviteAddress === 'internet' ? s.internetUrl : s.homeUrl;
    body.push(
      h(
        'section',
        { className: 'card' },
        h('h2', {}, 'How friends join'),
        h(
          'ol',
          {},
          h(
            'li',
            {},
            'Click ',
            h('strong', {}, 'Open Voicechat'),
            ', then ',
            h('strong', {}, 'Admin → Invites → Create invite link'),
            '.',
          ),
          h('li', {}, 'Send the link to a friend.'),
          h('li', {}, 'They install Voicechat, choose ', h('strong', {}, 'Join friends'), ' and paste the link.'),
        ),
        shareUrl ? h('p', { className: 'small muted' }, 'Server address: ') : null,
        shareUrl ? copyField(shareUrl, 'host-address') : null,
      ),
      addressChoice(s),
      h(
        'p',
        { className: 'small muted' },
        state.platform === 'win32'
          ? 'If Windows asks whether Voicechat or livekit-server may use the network, click Allow (tick Private and Public networks).'
          : state.platform === 'darwin'
            ? 'If macOS asks whether Voicechat or livekit-server may accept incoming connections, click Allow.'
            : 'Make sure your firewall allows the ports above.',
      ),
      h(
        'p',
        { className: 'small muted' },
        'Keep Voicechat open while friends are talking. Closing it stops the server.',
      ),
    );
    const open = h('button', { className: 'primary', textContent: 'Open Voicechat' });
    open.addEventListener('click', () => void api.openApp());
    const stop = h('button', { className: 'danger', textContent: 'Stop hosting' });
    stop.addEventListener('click', async () => {
      stop.disabled = true;
      await api.stopHosting();
      location.hash = 'home';
    });
    body.push(h('div', { className: 'row' }, open, stop));
  }

  root.replaceChildren(
    h(
      'div',
      { className: 'screen' },
      h('p', { className: 'small' }, back),
      h('header', { className: 'row spread' }, h('h1', {}, 'Hosting on this PC'), pill),
      ...body,
    ),
  );
}

function render() {
  if (page() === 'host') renderHost();
  else renderHome();
}

async function main() {
  state = await api.state();
  api.onHostStatus((host) => {
    state = { ...state, host };
    if (page() === 'host') renderHost();
  });
  window.addEventListener('hashchange', async () => {
    state = await api.state();
    render();
  });
  render();
}

void main();
