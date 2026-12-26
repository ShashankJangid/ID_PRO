import type { ColumnMapping, DataField } from '../types/index.ts';

export type MappingConfidence = 'high' | 'medium' | 'low';
export type MappingReason = 'exact' | 'alias' | 'content';

export interface MappingSuggestion extends ColumnMapping {
  score: number;
  confidence: MappingConfidence;
  reason: MappingReason;
}

interface FieldRule {
  field: DataField;
  exact: string[];
  contains: string[];
  excludes?: string[];
  priority: number;
}

/**
 * Normalize spreadsheet or nested API header names into clean lowercase space-separated tokens.
 * Examples:
 *  - "Emp_Code" -> "emp code"
 *  - "employee.personal.fullName" -> "full name"
 *  - "D.O.B." -> "dob"
 *  - "Contact No. (Primary)" -> "contact no primary"
 */
export function normalizeHeader(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';

  // Keep only last segment for dotted API keys (no spaces), preserving human headers like "Contact No. (Primary)"
  const isApiPath = !/\s/.test(trimmed) && trimmed.includes('.') && !/^(?:[a-z]\.){2,}[a-z]?\.?$/i.test(trimmed);
  const base = isApiPath
    ? (trimmed.split('.').pop() || trimmed)
    : trimmed;

  // Collapse dotted abbreviations like "d.o.b." -> "dob"
  const collapsedAbbr = base.replace(/\b([a-z])\.([a-z])\.([a-z])\.?/gi, '$1$2$3');

  return collapsedAbbr
    // Split camelCase / PascalCase boundaries
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[_\-/:()[\]#.,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const FIELD_RULES: FieldRule[] = [
  // Organization fields (most specific first)
  {
    field: 'orgAddress',
    priority: 10,
    exact: ['org address', 'company address', 'organization address', 'school address', 'institute address', 'office address', 'college address'],
    contains: ['org address', 'company address', 'organization address', 'school address', 'institute address', 'office address'],
  },
  {
    field: 'orgPhone',
    priority: 10,
    exact: ['org phone', 'company phone', 'organization phone', 'school phone', 'office phone', 'institute phone', 'helpline'],
    contains: ['org phone', 'company phone', 'organization phone', 'school phone', 'office phone', 'helpline'],
  },
  {
    field: 'orgEmail',
    priority: 10,
    exact: ['org email', 'company email', 'organization email', 'office email', 'school email', 'institute email'],
    contains: ['org email', 'company email', 'organization email', 'office email', 'school email'],
  },
  {
    field: 'orgWebsite',
    priority: 10,
    exact: ['org website', 'company website', 'organization website', 'website', 'web url', 'school website', 'site url'],
    contains: ['org website', 'company website', 'school website', 'website', 'web url'],
  },
  {
    field: 'orgTagline',
    priority: 9,
    exact: ['tagline', 'org tagline', 'subtitle', 'motto', 'slogan'],
    contains: ['tagline', 'motto', 'slogan'],
  },
  {
    field: 'orgEmergency',
    priority: 10,
    exact: ['org emergency', 'company emergency', 'school emergency', 'office emergency'],
    contains: ['org emergency', 'company emergency', 'school emergency'],
  },
  {
    field: 'orgName',
    priority: 9,
    exact: ['org name', 'organization', 'organization name', 'company name', 'company', 'institute name', 'institute', 'school name', 'school', 'college name', 'college'],
    contains: ['organization name', 'company name', 'institute name', 'school name', 'college name'],
  },

  // Core card fields
  {
    field: 'emergency',
    priority: 10,
    exact: [
      'emergency contact', 'emergency no', 'emergency number', 'emergency phone', 'emergency mobile',
      'emergency tel', 'emergency contact no', 'emergency contact number', 'emergency', 'in case of emergency',
      'ice', 'ice number', 'ice contact', 'alternate contact', 'alt contact', 'alternate mobile', 'alt mobile',
      'alternate phone', 'alt phone', 'secondary contact', 'secondary phone', 'secondary mobile',
      'parent phone', 'parent mobile', 'parent contact', 'guardian contact', 'guardian phone', 'guardian mobile',
    ],
    contains: ['emergency', 'in case of emergency', 'alt contact', 'alternate contact', 'alt mobile', 'alt phone', 'secondary phone', 'secondary contact'],
    excludes: ['org ', 'company ', 'school ', 'office ', 'name', 'relation'],
  },
  {
    field: 'dob',
    priority: 9,
    exact: ['date of birth', 'dob', 'birth date', 'birthdate', 'birthday', 'd o b', 'born on'],
    contains: ['date of birth', 'birth date', 'birthdate', 'birthday'],
  },
  {
    field: 'blood',
    priority: 9,
    exact: ['blood group', 'blood grp', 'bloodgroup', 'bld grp', 'b group', 'b grp', 'bg', 'blood type', 'blood'],
    contains: ['blood group', 'blood grp', 'bld grp', 'blood type', 'blood'],
    excludes: ['donor', 'pressure', 'sugar', 'test'],
  },
  {
    field: 'issued',
    priority: 8,
    exact: ['issued on', 'issue date', 'date of issue', 'issued date', 'issued', 'doi', 'doj', 'joining date', 'date of joining'],
    contains: ['issued on', 'issue date', 'date of issue', 'issued date'],
    excludes: ['issues', 'ticket', 'problem'],
  },
  {
    field: 'valid',
    priority: 8,
    exact: ['valid upto', 'valid up to', 'valid till', 'valid until', 'expiry date', 'expiration date', 'expiry', 'exp date', 'validity', 'valid thru', 'valid through'],
    contains: ['valid upto', 'valid up to', 'valid till', 'valid until', 'expiry date', 'expiration date', 'valid thru'],
    excludes: ['is valid', 'invalid', 'validation', 'status'],
  },
  {
    field: 'fatherPhoto',
    priority: 10,
    exact: ['father photo', 'father photo url', 'father image', 'father pic', 'fathers photo', 'dad photo', 'papa photo', 'fatherphoto', 'father img'],
    contains: ['father photo', 'fathers photo', 'father image', 'father pic', 'father img', 'dad photo', 'papa photo'],
    excludes: ['status', 'verified', 'uploaded', 'name', 'phone', 'mobile', 'contact'],
  },
  {
    field: 'motherPhoto',
    priority: 10,
    exact: ['mother photo', 'mother photo url', 'mother image', 'mother pic', 'mothers photo', 'mom photo', 'mama photo', 'motherphoto', 'mother img'],
    contains: ['mother photo', 'mothers photo', 'mother image', 'mother pic', 'mother img', 'mom photo', 'mama photo'],
    excludes: ['status', 'verified', 'uploaded', 'name', 'phone', 'mobile', 'contact'],
  },
  {
    field: 'guardianPhoto',
    priority: 10,
    exact: ['guardian photo', 'guardian photo url', 'guardian image', 'guardian pic', 'guardianphoto', 'guardian img', 'parent photo'],
    contains: ['guardian photo', 'guardian image', 'guardian pic', 'guardian img', 'parent photo'],
    excludes: ['status', 'verified', 'uploaded', 'name', 'phone', 'mobile', 'contact'],
  },
  {
    field: 'photo',
    priority: 9,
    exact: ['photo', 'photo url', 'photourl', 'image', 'image url', 'img url', 'picture', 'pic', 'avatar', 'profile pic', 'profile photo', 'headshot', 'portrait', 'student photo', 'employee photo', 'emp photo', 'passport photo', 'dp'],
    contains: ['photo url', 'image url', 'img url', 'profile photo', 'profile pic', 'student photo', 'emp photo', 'employee photo', 'passport photo', 'photo', 'avatar', 'headshot', 'portrait'],
    excludes: ['status', 'verified', 'uploaded', 'count', 'id type', 'id card', 'proof', 'father', 'mother', 'guardian', 'parent', 'mom', 'dad'],
  },
  {
    field: 'code',
    priority: 9,
    exact: [
      'emp code', 'employee code', 'emp id', 'employee id', 'emp no', 'employee no', 'emp number',
      'staff id', 'staff code', 'id no', 'id number', 'card id', 'card no', 'badge id', 'badge no',
      'student id', 'student code', 'adm no', 'admission no', 'admission number', 'admission id',
      'roll no', 'roll number', 'enrollment no', 'enrolment no', 'enrollment id', 'reg no',
      'registration no', 'registration number', 'scholar no', 'gr no', 'uid', 'code', 'id',
      'employeeid', 'studentid', 'empcode', 'rollno', 'idno',
    ],
    contains: [
      'emp code', 'employee code', 'emp id', 'employee id', 'staff id', 'staff code',
      'student id', 'adm no', 'admission no', 'admission number', 'roll no', 'roll number',
      'enrollment no', 'enrolment no', 'reg no', 'registration no', 'registration number',
      'id no', 'id number', 'badge no', 'card no', 'scholar no', 'emp no', 'employee no',
    ],
    excludes: [
      'pin', 'postal', 'zip', 'ifsc', 'micr', 'country', 'std', 'isd', 'branch', 'area',
      'promo', 'coupon', 'qr', 'bar', 'calling', 'dial', 'hs ', 'hsn', 'sac', 'school ', 'org ', 'company ', 'photo',
    ],
  },
  {
    field: 'role',
    priority: 8,
    exact: [
      'designation', 'designations', 'role', 'position', 'job title', 'title', 'post',
      'department', 'dept', 'class', 'grade', 'class section', 'class and section',
      'course', 'branch', 'stream', 'program', 'programme', 'standard', 'std', 'occupation', 'category',
    ],
    contains: ['designation', 'position', 'job title', 'department', 'dept', 'class section', 'course', 'programme'],
    excludes: ['postal', 'zip', 'pin', 'book', 'movie', 'id', 'code', 'no', 'number'],
  },
  {
    field: 'contact',
    priority: 8,
    exact: [
      'contact no', 'contact number', 'contact', 'phone no', 'phone number', 'phone',
      'mobile no', 'mobile number', 'mobile', 'primary mobile', 'primary mobile no',
      'primary contact', 'primary phone', 'cell', 'cell no', 'tel', 'telephone', 'whatsapp', 'whatsapp no', 'ph no',
    ],
    contains: ['contact no', 'contact number', 'phone no', 'phone number', 'mobile no', 'mobile number', 'primary mobile', 'primary contact', 'primary phone', 'whatsapp'],
    excludes: ['emergency', 'alt ', 'alternate', 'secondary', 'org ', 'company ', 'school ', 'office ', 'fax', 'parent', 'guardian', 'name', 'email', 'address'],
  },
  {
    field: 'address',
    priority: 8,
    exact: [
      'address', 'addr', 'residential address', 'permanent address', 'current address',
      'present address', 'home address', 'correspondence address', 'communication address',
      'mailing address', 'full address', 'street address', 'location', 'residence',
    ],
    contains: ['residential address', 'permanent address', 'current address', 'present address', 'home address', 'correspondence address', 'mailing address', 'full address', 'address'],
    excludes: ['org ', 'company ', 'school ', 'office ', 'institute ', 'email', 'ip ', 'mac ', 'web', 'url'],
  },
  {
    field: 'name',
    priority: 10,
    exact: [
      'full name', 'name', 'employee name', 'emp name', 'student name', 'staff name',
      'member name', 'holder name', 'card holder', 'cardholder', 'person name',
      'candidate name', 'applicant name', 'patient name', 'visitor name', 'user full name',
      'display name', 'first name', 'employeename', 'studentname',
    ],
    contains: ['full name', 'employee name', 'emp name', 'student name', 'staff name', 'member name', 'holder name', 'cardholder', 'person name', 'candidate name'],
    excludes: [
      'father', 'mother', 'guardian', 'parent', 'spouse', 'husband', 'wife', 'brother', 'sister',
      'school', 'company', 'org', 'organization', 'institute', 'college', 'office', 'branch',
      'file', 'user name', 'username', 'city', 'state', 'country', 'emergency', 'class',
      'dept', 'department', 'bank', 'nominee', 'reference', 'middle', 'last', 'surname', 'nick',
    ],
  },
  { field: 'custom1', priority: 5, exact: ['custom 1', 'custom1', 'field 1', 'field1', 'extra 1', 'extra1', 'father name', 'fathers name', 'father s name', 'house', 'section', 'email', 'email id'], contains: ['custom1', 'field1', 'extra1'] },
  { field: 'custom2', priority: 5, exact: ['custom 2', 'custom2', 'field 2', 'field2', 'extra 2', 'extra2', 'mother name', 'mothers name', 'mother s name', 'bus route', 'route', 'transport'], contains: ['custom2', 'field2', 'extra2'] },
  { field: 'custom3', priority: 5, exact: ['custom 3', 'custom3', 'field 3', 'field3', 'extra 3', 'extra3', 'aadhar', 'aadhaar', 'pan', 'nationality', 'gender', 'sex', 'shift', 'batch'], contains: ['custom3', 'field3', 'extra3'] },
];

const BLOOD_RE = /^(a|b|ab|o|0)\s*[+-]$/i;
const IMAGE_URL_RE = /^(data:image\/|https?:\/\/.+\.(png|jpe?g|webp|gif|bmp|svg)(\?.*)?$)/i;
const PHONE_RE = /^\+?[\d\s\-()]{7,18}$/;
const DATE_RE = /^(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2})$/;

function getColumnSamples(colIdx: number, sampleRows?: string[][]): string[] {
  if (!sampleRows || sampleRows.length === 0) return [];
  const vals: string[] = [];
  for (let r = 0; r < sampleRows.length && vals.length < 15; r++) {
    const v = String(sampleRows[r]?.[colIdx] ?? '').trim();
    if (v) vals.push(v);
  }
  return vals;
}

function getContentBoost(field: DataField, samples: string[]): number {
  if (samples.length === 0) return 0;
  const countMatch = (re: RegExp) => samples.filter((s) => re.test(s)).length;
  const ratio = (re: RegExp) => countMatch(re) / samples.length;

  switch (field) {
    case 'blood':
      return ratio(BLOOD_RE) >= 0.6 ? 35 : 0;
    case 'photo':
      return ratio(IMAGE_URL_RE) >= 0.5 ? 35 : 0;
    case 'contact':
    case 'emergency':
      return ratio(PHONE_RE) >= 0.6 ? 20 : 0;
    case 'dob':
    case 'issued':
    case 'valid': {
      const dateHits = samples.filter((s) => DATE_RE.test(s) || (/^\d{5}(\.\d+)?$/.test(s) && Number(s) >= 15000 && Number(s) <= 73050)).length;
      return dateHits / samples.length >= 0.6 ? 20 : 0;
    }
    default:
      return 0;
  }
}

function hasWordBoundary(haystack: string, token: string): boolean {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(haystack);
}

/**
 * Globally optimal scored column mapping with confidence metadata.
 * Scores every (header, field) pair, applies exclusion guards and optional sample-row
 * content heuristics, then assigns 1-to-1 from highest score to lowest.
 */
export function suggestMappingsWithMeta(
  headers: string[],
  sampleRows?: string[][]
): MappingSuggestion[] {
  interface Candidate {
    headerIdx: number;
    excelColumn: string;
    field: DataField;
    score: number;
    reason: MappingReason;
  }

  const candidates: Candidate[] = [];

  headers.forEach((header, headerIdx) => {
    const raw = String(header ?? '').trim();
    if (!raw) return;
    const norm = normalizeHeader(raw);
    if (!norm) return;
    const samples = getColumnSamples(headerIdx, sampleRows);

    for (const rule of FIELD_RULES) {
      if (rule.excludes?.some((ex) => norm.includes(ex.trim()) && (ex.trim().length > 3 || hasWordBoundary(norm, ex.trim())))) {
        continue;
      }

      let score = 0;
      let reason: MappingReason = 'alias';

      if (rule.exact.includes(norm)) {
        score = 100 + rule.priority;
        reason = 'exact';
      } else {
        // Prefer longer, more specific phrase matches
        let bestLen = 0;
        for (const phrase of rule.contains) {
          const isShort = phrase.length <= 3;
          const matched = isShort ? hasWordBoundary(norm, phrase) : norm.includes(phrase);
          if (matched && phrase.length > bestLen) {
            bestLen = phrase.length;
          }
        }
        if (bestLen > 0) {
          score = 65 + Math.min(25, bestLen * 2) + rule.priority;
          reason = 'alias';
        }
      }

      const contentBoost = getContentBoost(rule.field, samples);
      if (score > 0) {
        score += contentBoost;
      } else if (contentBoost >= 35 && rule.field === 'blood') {
        // Only infer from pure content when unambiguously blood group or image URLs
        score = 60;
        reason = 'content';
      } else if (contentBoost >= 35 && rule.field === 'photo') {
        score = 60;
        reason = 'content';
      }

      if (score > 0) {
        candidates.push({ headerIdx, excelColumn: header, field: rule.field, score, reason });
      }
    }
  });

  // Sort globally by highest score first, breaking ties by earlier column index
  candidates.sort((a, b) => b.score - a.score || a.headerIdx - b.headerIdx);

  const usedHeaders = new Set<number>();
  const usedFields = new Set<DataField>();
  const chosen: MappingSuggestion[] = [];

  for (const c of candidates) {
    if (usedHeaders.has(c.headerIdx) || usedFields.has(c.field)) continue;
    usedHeaders.add(c.headerIdx);
    usedFields.add(c.field);
    chosen.push({
      excelColumn: c.excelColumn,
      field: c.field,
      score: c.score,
      confidence: c.score >= 100 ? 'high' : c.score >= 70 ? 'medium' : 'low',
      reason: c.reason,
    });
  }

  // Return in original spreadsheet column order for stable UX
  return chosen.sort(
    (a, b) => headers.indexOf(a.excelColumn) - headers.indexOf(b.excelColumn)
  );
}

/**
 * Backward-compatible mapping helper returning `ColumnMapping[]`.
 */
export function suggestMappings(headers: string[], sampleRows?: string[][]): ColumnMapping[] {
  return suggestMappingsWithMeta(headers, sampleRows).map(({ excelColumn, field }) => ({
    excelColumn,
    field,
  }));
}
