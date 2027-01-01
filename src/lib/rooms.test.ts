import assert from 'node:assert/strict';
import { test } from 'node:test';
import { elapsedMs, stateAt } from './focus.ts';
import { clockOffset, roomRun, type Room } from './rooms.ts';

const room: Room = { id: 'r', owner_id: 'o', name: 'n', focus_min: 25, break_min: 5, rounds: 2,
  started_at: '2027-01-04T10:00:00Z', paused_at: null, paused_ms: 0 };
const start = Date.parse(room.started_at!);

test('offset compares the server time with the middle of the request', () => {
  assert.equal(clockOffset('1970-01-01T00:00:10Z', 1000, 3000), 8000);
});

test('two devices with different clocks show the same time', () => {
  const server = start + 7 * 60_000;
  for (const wrongBy of [-3_600_000, 0, 90_000]) {
    const device = server + wrongBy;
    const offset = clockOffset(new Date(server).toISOString(), device, device);
    const run = roomRun(room)!;
    assert.equal(stateAt(run.config, elapsedMs(run, device + offset)).remainingMs, 18 * 60_000);
  }
});

test('no timer, and a paused one', () => {
  assert.equal(roomRun({ ...room, started_at: null }), null);
  const run = roomRun({ ...room, paused_at: '2027-01-04T10:10:00Z', paused_ms: 60_000 })!;
  assert.equal(elapsedMs(run, start + 99 * 60_000), 9 * 60_000);
});
