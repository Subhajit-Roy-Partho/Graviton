import { cookies } from 'next/headers';
import { decodeMockAuthUser, MOCK_AUTH_COOKIE, USE_MOCK_AUTH, MockAuthUser } from '@/lib/mockAuth';

export async function getMockAuthUserFromCookies(): Promise<MockAuthUser | null> {
  if (!USE_MOCK_AUTH) {
    return null;
  }

  const cookieStore = await cookies();
  return decodeMockAuthUser(cookieStore.get(MOCK_AUTH_COOKIE)?.value);
}
