/** The screen-share picker: choose a screen or window, optionally with the computer's sound. */
import type { CaptureSource, PickerInfo } from '../shared/ipc';
import { api, h } from './api';

const root = document.getElementById('root')!;
let selected: string | null = null;

function tile(source: CaptureSource, onPick: (id: string, share: boolean) => void) {
  const button = h(
    'button',
    { type: 'button', className: 'tile', title: source.name },
    source.thumbnail ? h('img', { src: source.thumbnail, alt: '' }) : h('div', { className: 'thumb-empty' }),
    h('span', { className: 'tile-name' }, source.name),
  );
  button.dataset.sourceId = source.id;
  button.addEventListener('click', () => onPick(source.id, false));
  button.addEventListener('dblclick', () => onPick(source.id, true));
  return button;
}

function empty() {
  const retry = h('button', { textContent: 'Try again', type: 'button' });
  retry.addEventListener('click', load);
  return h('div', { className: 'notice' }, h('p', {}, 'No screens or windows were found to share.'), retry);
}

function load() {
  root.replaceChildren(h('p', { className: 'muted pad' }, 'Looking for screens and windows…'));
  api.picker.info().then(render, () => api.picker.cancel());
}

function render(info: PickerInfo) {
  const share = h('button', { className: 'primary', textContent: 'Share', disabled: true, type: 'button' });
  const cancel = h('button', { textContent: 'Cancel', type: 'button' });
  const audio = h('input', { type: 'checkbox', id: 'audio' });

  const pick = (id: string, immediately: boolean) => {
    selected = id;
    for (const el of root.querySelectorAll<HTMLElement>('.tile'))
      el.classList.toggle('selected', el.dataset.sourceId === id);
    share.disabled = false;
    if (immediately) share.click();
  };
  share.addEventListener(
    'click',
    () => selected && api.picker.choose({ sourceId: selected, shareAudio: audio.checked }),
  );
  cancel.addEventListener('click', () => api.picker.cancel());

  const group = (title: string, kind: CaptureSource['kind']) => {
    const items = info.sources.filter((s) => s.kind === kind);
    if (!items.length) return null;
    return h('section', {}, h('h2', {}, title), h('div', { className: 'tiles' }, ...items.map((s) => tile(s, pick))));
  };

  const permission = info.needsScreenPermission
    ? (() => {
        const open = h('button', { textContent: 'Open System Settings', type: 'button' });
        open.addEventListener(
          'click',
          () => void api.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'),
        );
        return h(
          'div',
          { className: 'notice' },
          h(
            'p',
            {},
            'Voicechat needs permission to record your screen. In System Settings → Privacy & Security → Screen ' +
              'Recording, turn on Voicechat, then quit and reopen Voicechat.',
          ),
          open,
        );
      })()
    : null;

  root.replaceChildren(
    h(
      'div',
      { className: 'picker' },
      h('h1', {}, 'Share your screen'),
      permission,
      h(
        'div',
        { className: 'picker-scroll' },
        group('Screens', 'screen'),
        group('Windows', 'window'),
        info.sources.length ? null : empty(),
      ),
      h(
        'footer',
        { className: 'row spread' },
        info.canShareSystemAudio
          ? h(
              'label',
              { className: 'check' },
              audio,
              h(
                'span',
                {},
                "Also share my computer's sound",
                h('br'),
                h(
                  'span',
                  { className: 'small muted' },
                  'Others will hear the voice chat in it too, so use headphones.',
                ),
              ),
            )
          : h('span'),
        h('div', { className: 'row' }, cancel, share),
      ),
    ),
  );
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') api.picker.cancel();
});

load();
