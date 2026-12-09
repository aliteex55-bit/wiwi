import type { ChatMessage, Room } from '@voicechat/shared';
import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useConnection } from '../../realtime/socket';
import { useChat } from '../../stores/chat';
import { Linkified } from './Linkified';

const GROUP_WINDOW = 5 * 60 * 1000;
const time = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
const dayLabel = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

export function ChatView({ room }: { room: Room }) {
  const chat = useChat((s) => s.rooms[room.id]);
  const { loadLatest, loadOlder, send, dismiss } = useChat.getState();
  const connected = useConnection((s) => s.status === 'open');
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const heightBeforeOlder = useRef<number | null>(null);

  useEffect(() => {
    setError(null);
    stickToBottom.current = true;
    loadLatest(room.id).catch((e) => setError(e.message));
  }, [room.id, loadLatest]);

  const messageCount = (chat?.messages.length ?? 0) + (chat?.pending.length ?? 0);

  // Keep the view pinned to the newest message unless the reader has scrolled up;
  // when older messages are prepended, keep the reader's place.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (heightBeforeOlder.current !== null) {
      el.scrollTop += el.scrollHeight - heightBeforeOlder.current;
      heightBeforeOlder.current = null;
    } else if (stickToBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messageCount, room.id]);

  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (el.scrollTop < 60 && chat?.hasMore && !chat.loadingOlder) {
      heightBeforeOlder.current = el.scrollHeight;
      void loadOlder(room.id);
    }
  }

  function submit() {
    const body = draft.trim();
    if (!body) return;
    if (send(room.id, body)) {
      setDraft('');
      stickToBottom.current = true;
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  const messages = chat?.messages ?? [];

  return (
    <section className="chat">
      <header className="panel-header">
        <h2 className="room-title">
          <span className="room-hash">#</span> {room.name}
        </h2>
        {!connected && <span className="small warn">Reconnecting…</span>}
      </header>

      <div className="chat-scroll" ref={scroller} onScroll={onScroll} data-testid="chat-scroll">
        {chat?.loaded && !chat.hasMore && (
          <div className="chat-start muted small">This is the start of #{room.name}.</div>
        )}
        {chat?.loadingOlder && <div className="muted small center">Loading older messages…</div>}
        {messages.map((m, i) => (
          <MessageRow key={m.id} message={m} previous={messages[i - 1]} />
        ))}
        {chat?.pending.map((p) => (
          <div key={p.nonce} className={`message pending ${p.error ? 'failed' : ''}`}>
            <div className="message-body">{p.body}</div>
            {p.error && (
              <div className="small error">
                Not sent: {p.error}{' '}
                <button className="link" onClick={() => dismiss(room.id, p.nonce)}>
                  Dismiss
                </button>
              </div>
            )}
          </div>
        ))}
        {error && <p className="error pad">{error}</p>}
      </div>

      <div className="composer">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={connected ? `Message #${room.name}` : 'Reconnecting…'}
          rows={Math.min(6, draft.split('\n').length)}
          maxLength={4000}
          aria-label="Message"
        />
      </div>
    </section>
  );
}

function MessageRow({ message, previous }: { message: ChatMessage; previous?: ChatMessage }) {
  const newDay =
    !previous || new Date(previous.createdAt).toDateString() !== new Date(message.createdAt).toDateString();
  const grouped =
    !newDay && previous?.author?.id === message.author?.id && message.createdAt - previous!.createdAt < GROUP_WINDOW;

  return (
    <>
      {newDay && <div className="day-divider small muted">{dayLabel(message.createdAt)}</div>}
      <div className={`message ${grouped ? 'grouped' : ''}`}>
        {!grouped && (
          <div className="message-head">
            <span className="author">{message.author?.displayName ?? 'Deleted user'}</span>
            {message.author?.kind === 'bot' && <span className="tag">bot</span>}
            <span className="small muted">{time(message.createdAt)}</span>
          </div>
        )}
        <div className="message-body" title={new Date(message.createdAt).toLocaleString()}>
          <Linkified text={message.body} />
        </div>
      </div>
    </>
  );
}
