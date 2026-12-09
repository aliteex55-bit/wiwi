import type { AdminRoom, PublicUser } from '@voicechat/shared';
import { type FormEvent, useState } from 'react';
import { api } from '../../api/client';

export function RoomsPanel({
  rooms,
  users,
  refresh,
}: {
  rooms: AdminRoom[];
  users: PublicUser[];
  refresh: () => void;
}) {
  const [name, setName] = useState('');
  const [addEveryone, setAddEveryone] = useState(true);
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    }
    refresh();
  };

  async function create(e: FormEvent) {
    e.preventDefault();
    await run(() => api.admin.createRoom({ name, memberIds: addEveryone ? users.map((u) => u.id) : [] }));
    setName('');
  }

  return (
    <section className="admin-section">
      <h2>Rooms</h2>
      <form className="row gap" onSubmit={create}>
        <input
          placeholder="New room name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={48}
          required
        />
        <label className="inline nowrap">
          <input type="checkbox" checked={addEveryone} onChange={(e) => setAddEveryone(e.target.checked)} />
          Add everyone
        </label>
        <button className="primary">Create room</button>
      </form>
      {error && <p className="error">{error}</p>}

      <div className="admin-rooms">
        {rooms.map((room) => (
          <div key={room.id} className="admin-room">
            <div className="row gap">
              <strong className="grow"># {room.name}</strong>
              <span className="muted small">{room.memberIds.length} members</span>
              <button className="icon-text" onClick={() => setOpen(open === room.id ? null : room.id)}>
                {open === room.id ? 'Done' : 'Members'}
              </button>
              <button
                className="icon-text"
                onClick={() => {
                  const next = prompt('New name for the room', room.name);
                  if (next && next.trim() !== room.name) void run(() => api.admin.renameRoom(room.id, next.trim()));
                }}
              >
                Rename
              </button>
              <button
                className="icon-text danger"
                onClick={() => {
                  if (confirm(`Delete #${room.name} and all its messages?`))
                    void run(() => api.admin.deleteRoom(room.id));
                }}
              >
                Delete
              </button>
            </div>
            {open === room.id && (
              <div className="member-grid">
                {users.map((u) => {
                  const member = room.memberIds.includes(u.id);
                  return (
                    <label key={u.id} className="inline">
                      <input
                        type="checkbox"
                        checked={member}
                        onChange={() =>
                          void run(() =>
                            member ? api.admin.removeMember(room.id, u.id) : api.admin.addMember(room.id, u.id),
                          )
                        }
                      />
                      {u.displayName} <span className="muted small">@{u.username}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        ))}
        {rooms.length === 0 && <p className="muted small">No rooms yet.</p>}
      </div>
    </section>
  );
}
