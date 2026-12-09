import { useRooms } from '../../stores/rooms';

/**
 * Display names come from the server's member list, keyed by user id taken from the LiveKit
 * identity (which the server fixes in the token). A participant cannot rename themselves here.
 */
export function useDisplayName(roomId: number | null) {
  const members = useRooms((s) => (roomId === null ? undefined : s.members[roomId]));
  return (userId: number | null, fallback: string) => members?.find((m) => m.id === userId)?.displayName ?? fallback;
}
