import { create } from 'zustand';
import { realtime } from '../realtime/socket';

export const usePresence = create<{ online: Set<number> }>(() => ({ online: new Set() }));

realtime.subscribe((m) => {
  if (m.type === 'hello') usePresence.setState({ online: new Set(m.online) });
  if (m.type === 'presence') {
    const online = new Set(usePresence.getState().online);
    if (m.online) online.add(m.userId);
    else online.delete(m.userId);
    usePresence.setState({ online });
  }
});
