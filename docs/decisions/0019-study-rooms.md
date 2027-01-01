# 19. Study rooms: the database owns the timer, devices compute the rest

- **Status:** Proposed
- **Date:** 2027-01-01

## Context

Classmates want to study together with one Pomodoro timer and shared goals (#123). The timer must
stay in step although devices have different clocks and may sleep.

## Decision

Rooms are three tables with membership RLS, like group projects; the owner invites by email. The
room stores only when the timer started, its pauses and its lengths. Only `control_room_timer()`
writes them, with the database clock, and any member may call it. Each device measures its offset
with `server_time()` and computes the phase with the same code as the solo timer (`lib/focus.ts`).
Supabase Realtime tells open screens to reload; a 10 second poll covers a lost connection.

## Consequences

- Nothing is sent every second, and a device that wakes up is right at once.
- The offset assumes the request and reply take equally long; on a slow link it can be a second or
  so out.
- Any member can stop the timer or change any goal's tick. Rooms are for people who know each other.
- Time in a room is not added to personal focus history (#115).
- No presence: the member list does not show who is looking now.
