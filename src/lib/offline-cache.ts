// #121: copies of opened lectures, kept on the device for reading without a connection.
// The storage is passed in, so this runs under `node --test`.

export type SavedCard = { id: string; front: string; back: string };
export type SavedLecture = {
  id: string;
  title: string;
  page_count: number | null;
  summary: string;
  flashcards: SavedCard[];
};
export type SavedUser = { id: string; email: string };

export type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

const USER_KEY = 'offline:user';
const LECTURES_KEY = 'offline:lectures';

export function createOfflineCache(storage: Storage) {
  // Saves read, change and write one value, so they run one at a time.
  let queue: Promise<unknown> = Promise.resolve();
  function inOrder<T>(work: () => Promise<T>): Promise<T> {
    const next = queue.then(work, work);
    queue = next.catch(() => {});
    return next;
  }

  async function read<T>(key: string, fallback: T): Promise<T> {
    try {
      const text = await storage.getItem(key);
      return text ? (JSON.parse(text) as T) : fallback;
    } catch {
      return fallback;
    }
  }
  const lectures = () => read<Record<string, SavedLecture>>(LECTURES_KEY, {});
  const write = (all: Record<string, SavedLecture>) => storage.setItem(LECTURES_KEY, JSON.stringify(all));

  return {
    user: () => inOrder(() => read<SavedUser | null>(USER_KEY, null)),

    // Another account's copies are removed before this one is remembered.
    setUser: (user: SavedUser) => inOrder(async () => {
      const previous = await read<SavedUser | null>(USER_KEY, null);
      if (previous && previous.id !== user.id) await storage.removeItem(LECTURES_KEY);
      await storage.setItem(USER_KEY, JSON.stringify(user));
    }),

    // Does nothing when no one is signed in, so a late save cannot undo clear().
    save: (patch: { id: string } & Partial<SavedLecture>) => inOrder(async () => {
      if (!(await read<SavedUser | null>(USER_KEY, null))) return;
      const all = await lectures();
      const blank: SavedLecture = { id: patch.id, title: '', page_count: null, summary: '', flashcards: [] };
      all[patch.id] = Object.assign(blank, all[patch.id], patch);
      await write(all);
    }),

    list: () => inOrder(async () =>
      Object.values(await lectures()).sort((a, b) => a.title.localeCompare(b.title))),

    // Drops copies of lectures that no longer exist.
    keepOnly: (ids: string[]) => inOrder(async () => {
      const all = await lectures();
      const kept = Object.fromEntries(Object.entries(all).filter(([id]) => ids.includes(id)));
      if (Object.keys(kept).length !== Object.keys(all).length) await write(kept);
    }),

    clear: () => inOrder(async () => {
      await storage.removeItem(LECTURES_KEY);
      await storage.removeItem(USER_KEY);
    }),
  };
}
