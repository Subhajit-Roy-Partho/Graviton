import { cookies } from 'next/headers';
import { User } from '@/lib/types';

export const MOCK_AUTH_COOKIE = 'graviton_mock_auth';
export const USE_MOCK_AUTH = process.env.NEXT_PUBLIC_USE_MOCK_AUTH === 'true';

export interface MockAuthUser {
  id: string;
  username: string;
  name: string;
  role: User['role'];
  section?: string;
}

export function encodeMockAuthUser(user: MockAuthUser): string {
  return Buffer.from(JSON.stringify(user), 'utf8').toString('base64url');
}

export function decodeMockAuthUser(value: string | undefined | null): MockAuthUser | null {
  if (!value) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Partial<MockAuthUser>;
    if (!parsed.id || !parsed.username || !parsed.name || !parsed.role) {
      return null;
    }
    return {
      id: parsed.id,
      username: parsed.username,
      name: parsed.name,
      role: parsed.role,
      section: parsed.section,
    };
  } catch {
    return null;
  }
}

export async function getMockAuthUserFromCookies(): Promise<MockAuthUser | null> {
  if (!USE_MOCK_AUTH) {
    return null;
  }

  const cookieStore = await cookies();
  return decodeMockAuthUser(cookieStore.get(MOCK_AUTH_COOKIE)?.value);
}
