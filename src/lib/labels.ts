// Friendly wording for a lecture's raw status (issue #62).
const STATUS: Record<string, string> = {
  PROCESSING: 'Processing',
  READY: 'Ready',
  FAILED: 'Failed',
};

export function statusLabel(status: string): string {
  return STATUS[status] ?? status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
}
