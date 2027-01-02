// Profile photo checks. The limits mirror the `avatars` bucket (migration 0035).

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

const TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export function avatarType(name: string): string | null {
  return TYPES[name.slice(name.lastIndexOf('.') + 1).toLowerCase()] ?? null;
}

export function validateAvatar(name: string, size: number | undefined): string | null {
  if (!avatarType(name)) return 'Use a jpg, png or webp image.';
  if (size === 0) return 'The file is empty.';
  if (size !== undefined && size > MAX_AVATAR_BYTES) return 'The image is larger than 2 MB.';
  return null;
}

export function avatarPath(userId: string): string {
  return `${userId}/avatar`;
}
