import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clashingBlock, formatClock, parseClock } from './timetable.ts';

// 2027-01-04 is a Monday.
const blocks = [{ id: '1', label: 'Math', weekday: 0, start_minute: 600, end_minute: 720 }];
const local = (day: number, hour: number, minute = 0) => new Date(2027, 0, day, hour, minute).toISOString();

test('parseClock reads times and refuses the rest', () => {
  assert.equal(parseClock('9:30'), 570);
  assert.equal(parseClock(' 24:00 '), 1440);
  for (const bad of ['', '10', '10:60', '24:30', '10.30']) assert.equal(parseClock(bad), null, bad);
});

test('formatClock pads hours and minutes', () => {
  assert.equal(formatClock(545), '09:05');
});

test('clashingBlock finds an overlap on the same weekday only', () => {
  assert.equal(clashingBlock(local(4, 11), 30, blocks)?.label, 'Math');
  assert.equal(clashingBlock(local(4, 9), 60, blocks), undefined);
  assert.equal(clashingBlock(local(4, 12), 60, blocks), undefined);
  assert.equal(clashingBlock(local(5, 11), 30, blocks), undefined);
});
