// #123: a room's timer comes from the database clock; each device corrects for its own.
import type { Run } from './focus';

export type Room = {
  id: string; owner_id: string; name: string; focus_min: number; break_min: number; rounds: number;
  started_at: string | null; paused_at: string | null; paused_ms: number;
};

export const ROOM_COLUMNS = 'id, owner_id, name, focus_min, break_min, rounds, started_at, paused_at, paused_ms';

// Add this to Date.now() to get the server's time. Assumes the reply took as long as the request.
export const clockOffset = (serverTime: string, sentAt: number, receivedAt: number): number =>
  Date.parse(serverTime) - (sentAt + receivedAt) / 2;

export const roomRun = (room: Room): Run | null =>
  room.started_at === null ? null : {
    config: { focusMin: room.focus_min, breakMin: room.break_min, rounds: room.rounds },
    startedAt: Date.parse(room.started_at),
    pausedAt: room.paused_at === null ? null : Date.parse(room.paused_at),
    pausedMs: room.paused_ms,
    objective: '',
  };
