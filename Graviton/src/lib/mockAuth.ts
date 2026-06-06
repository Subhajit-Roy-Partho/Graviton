import { User } from '@/lib/types';

export const MOCK_AUTH_COOKIE = 'graviton_mock_auth';
export const USE_MOCK_AUTH = process.env.NEXT_PUBLIC_USE_MOCK_AUTH === 'true';

export interface MockAuthUser {
  id: string;
  username: string;
  name: string;
  role: User['role'];
  section?: string;
  assignedSections?: string[];
}

function toBase64Url(value: string): string {
  return Buffer.from(value, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(value: string): string {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(`${normalized}${padding}`, 'base64').toString('utf8');
}

export function encodeMockAuthUser(user: MockAuthUser): string {
  return toBase64Url(JSON.stringify(user));
}

export function decodeMockAuthUser(value: string | undefined | null): MockAuthUser | null {
  if (!value) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(value)) as Partial<MockAuthUser>;
    if (!parsed.id || !parsed.username || !parsed.name || !parsed.role) {
      return null;
    }
    return {
      id: parsed.id,
      username: parsed.username,
      name: parsed.name,
      role: parsed.role,
      section: parsed.section,
      assignedSections: Array.isArray(parsed.assignedSections)
        ? parsed.assignedSections.map(String).filter(Boolean)
        : [],
    };
  } catch {
    return null;
  }
}
