export const BULK_EMAIL_PLACEHOLDERS = [
  { token: '{{companyName}}', label: '企業名' },
  { token: '{{locationName}}', label: '拠点' },
  { token: '{{contactName}}', label: '連絡先名' },
] as const;

export function applyBulkEmailPlaceholders(
  template: string,
  vars: { companyName: string; contactName: string; locationName: string },
): string {
  return template
    .replace(/\{\{\s*companyName\s*\}\}/g, vars.companyName)
    .replace(/\{\{\s*contactName\s*\}\}/g, vars.contactName)
    .replace(/\{\{\s*locationName\s*\}\}/g, vars.locationName);
}

export function pickContactDetailForMail(contact: {
  details?: {
    email?: string;
    isPrimary: boolean;
    location?: { name: string } | null;
  }[];
}) {
  const details = contact.details ?? [];
  const primary = details.filter((d) => d.isPrimary);
  const pool = primary.length > 0 ? primary : details;
  for (const d of pool) {
    if (d.email?.trim()) return d;
  }
  return pool[0] ?? details[0];
}

export function primaryEmail(contact: {
  details?: { email?: string; isPrimary: boolean }[];
}): string {
  return pickContactDetailForMail(contact)?.email?.trim() || '';
}

export function primaryLocationName(contact: {
  details?: {
    email?: string;
    isPrimary: boolean;
    location?: { name: string } | null;
  }[];
}): string {
  return pickContactDetailForMail(contact)?.location?.name?.trim() || '';
}

export function insertAtCursor(
  value: string,
  token: string,
  start: number,
  end: number,
): { next: string; caret: number } {
  const next = value.slice(0, start) + token + value.slice(end);
  return { next, caret: start + token.length };
}
