// Client-side checks for lecture recordings. The limits mirror the `recordings` bucket and
// supabase/functions/_shared/recording.ts (ADR 0013).

export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
export const MAX_AUDIO_SECONDS = 30 * 60;

const TYPES: Record<string, string> = {
  flac: 'audio/flac',
  mp3: 'audio/mpeg',
  mpeg: 'audio/mpeg',
  mpga: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  webm: 'audio/webm',
};

// The type sent to Storage comes from the name: pickers report many variants the bucket refuses.
export function audioType(name: string): string | null {
  return TYPES[name.slice(name.lastIndexOf('.') + 1).toLowerCase()] ?? null;
}

// What a browser recording is called: Chrome and Firefox record webm, Safari mp4.
export function recordingExtension(mime: string): 'webm' | 'mp4' | 'ogg' {
  return mime.startsWith('audio/mp4') ? 'mp4' : mime.startsWith('audio/ogg') ? 'ogg' : 'webm';
}

// `seconds` is left out when the length cannot be read; the server checks it again.
export function validateAudio(name: string, size: number | undefined, seconds?: number): string | null {
  if (!audioType(name)) return 'Use a flac, mp3, mp4, m4a, ogg, wav or webm audio file.';
  if (size === 0) return 'The file is empty.';
  if (size !== undefined && size > MAX_AUDIO_BYTES) return 'The recording is larger than 25 MB.';
  if (seconds !== undefined && Number.isFinite(seconds) && seconds > MAX_AUDIO_SECONDS + 60) {
    return 'Recordings can be up to 30 minutes.';
  }
  return null;
}

export function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
