import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/lib/authOptions';
import { AdminActor } from './types';
import { getMockAuthUserFromCookies } from '@/lib/mockAuthServer';

interface SessionUserShape {
  id?: string;
  name?: string | null;
  role?: string;
  username?: string;
}

export async function getAdminActor(): Promise<{ actor: AdminActor | null; response?: NextResponse }> {
  const mockUser = await getMockAuthUserFromCookies();
  if (mockUser) {
    if (mockUser.role !== 'ta' && mockUser.role !== 'professor') {
      return {
        actor: null,
        response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
      };
    }

    return {
      actor: {
        id: mockUser.id,
        name: mockUser.name,
        role: mockUser.role,
        username: mockUser.username,
      },
    };
  }

  const session = await getServerSession(authOptions);
  const user = (session?.user || null) as SessionUserShape | null;

  if (!user?.id || !user.role) {
    return {
      actor: null,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  if (user.role !== 'ta' && user.role !== 'professor') {
    return {
      actor: null,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    };
  }

  return {
    actor: {
      id: user.id,
      name: user.name || user.username || user.id,
      role: user.role as AdminActor['role'],
      username: user.username,
    },
  };
}

export async function getAuthenticatedUser() {
  const mockUser = await getMockAuthUserFromCookies();
  if (mockUser) {
    return { user: mockUser };
  }

  const session = await getServerSession(authOptions);
  const user = session?.user as SessionUserShape | undefined;

  if (!user?.id || !user.role) {
    return { user: null, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }

  return { user };
}
