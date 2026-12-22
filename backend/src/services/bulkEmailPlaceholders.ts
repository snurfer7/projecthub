/** 差込プレースホルダ。未定義の {{…}} はそのまま残す。 */
export function applyBulkEmailPlaceholders(
  template: string,
  vars: { companyName: string; contactName: string; locationName: string },
): string {
  return template
    .replace(/\{\{\s*companyName\s*\}\}/g, vars.companyName)
    .replace(/\{\{\s*contactName\s*\}\}/g, vars.contactName)
    .replace(/\{\{\s*locationName\s*\}\}/g, vars.locationName);
}

export function formatContactName(lastName: string, firstName: string): string {
  return `${lastName}${firstName}`.trim() || `${lastName} ${firstName}`.trim();
}

/** 画面の formatCompanyName と同じ。法人格と位置があるときだけ組み立てる。 */
export function formatCompanyDisplayName(company: {
  name: string;
  legalEntityStatus?: { name: string } | null;
  legalEntityPosition?: string | null;
}): string {
  const statusName = company.legalEntityStatus?.name;
  if (!statusName || !company.legalEntityPosition) {
    return company.name;
  }
  if (company.legalEntityPosition === '前') {
    return `${statusName}　${company.name}`;
  }
  if (company.legalEntityPosition === '後') {
    return `${company.name}　${statusName}`;
  }
  return company.name;
}

type ContactDetailForMail = {
  email: string | null;
  isPrimary: boolean;
  location?: { name: string } | null;
};

/** 宛先メールに使う ContactDetail（primary があればその中、なければ全体。メールありを優先）。 */
export function pickContactDetailForMail<T extends ContactDetailForMail>(details: T[]): T | undefined {
  const primary = details.filter((d) => d.isPrimary);
  const pool = primary.length > 0 ? primary : details;
  for (const d of pool) {
    if (d.email?.trim()) return d;
  }
  return pool[0] ?? details[0];
}

export function resolveContactEmail(details: ContactDetailForMail[]): string {
  const detail = pickContactDetailForMail(details);
  return detail?.email?.trim() || '';
}

export function resolveContactLocationName(details: ContactDetailForMail[]): string {
  return pickContactDetailForMail(details)?.location?.name?.trim() || '';
}
