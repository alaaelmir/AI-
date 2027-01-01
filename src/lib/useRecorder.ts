import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { MAX_AUDIO_SECONDS } from './recording';

export const canRecord =
  Platform.OS === 'web' &&
  typeof MediaRecorder !== 'undefined' &&
  !!globalThis.navigator?.mediaDevices?.getUserMedia;

// Browser recording (ADR 0013): mono, 48 kbit/s, stopped at 30 minutes. `onDone` gets the audio.
export function useRecorder(onDone: (audio: Blob) => void) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const starting = useRef(false);
  const done = useRef(onDone);
  done.current = onDone;

  const stop = useCallback(() => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }, []);

  async function start(): Promise<string | null> {
    if (recorder.current || starting.current) return null;
    starting.current = true;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
    } catch {
      return 'The microphone could not be used. Allow it in the browser and try again.';
    } finally {
      starting.current = false;
    }
    const mimeType = ['audio/webm', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t));
    const next = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 48_000 });
    const chunks: Blob[] = [];
    next.ondataavailable = (e) => { chunks.push(e.data); };
    next.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      recorder.current = null;
      setRecording(false);
      done.current(new Blob(chunks, { type: next.mimeType }));
    };
    recorder.current = next;
    next.start(1000);
    setSeconds(0);
    setRecording(true);
    return null;
  }

  useEffect(() => {
    if (!recording) return;
    const started = Date.now();
    const t = setInterval(() => {
      const elapsed = Math.floor((Date.now() - started) / 1000);
      setSeconds(elapsed);
      if (elapsed >= MAX_AUDIO_SECONDS) stop();
    }, 500);
    return () => clearInterval(t);
  }, [recording, stop]);

  // Leaving the screen throws the recording away and frees the microphone.
  useEffect(() => () => {
    const r = recorder.current;
    if (!r) return;
    r.onstop = null;
    r.stream.getTracks().forEach((t) => t.stop());
  }, []);

  return { recording, seconds, start, stop };
}
