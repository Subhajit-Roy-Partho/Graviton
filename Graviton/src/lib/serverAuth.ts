import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/lib/authOptions';
import { db, ensureCoreSchema } from '@/lib/db';
import { getMockAuthUserFromCookies } from '@/lib/mockAuthServer';
import { Role } from '@/lib/types';

type UserRow = Record<string, unknown>;

export interface AppUser {
  id: string;
  username: string;
  name: string;
  role: Role;
  section: string | null;
  assignedSections: string[];
  canvasUserId: string | null;
}

function parseAssignedSections(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map(String).filter(Boolean);
  }

  if (typeof value !== 'string' || value.trim() === '') {
    return [];
  }

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function normalizeUserRow(row: UserRow): AppUser {
  return {
    id: String(row.id),
    username: String(row.username || row.id),
    name: String(row.name || row.username || row.id),
    role: String(row.role || 'student') as Role,
    section: row.section ? String(row.section) : null,
    assignedSections: parseAssignedSections(row.assigned_sections),
    canvasUserId: row.canvas_user_id ? String(row.canvas_user_id) : null,
  };
}

async function lookupUserByIdentity(id?: string | null, username?: string | null): Promise<AppUser | null> {
  await ensureCoreSchema();

  if (id) {
    const byId = await db.execute({
      sql: 'SELECT * FROM users WHERE id = ? LIMIT 1',
      args: [id],
    });

    if (byId.rows[0]) {
      return normalizeUserRow(byId.rows[0] as UserRow);
    }
  }

  if (username) {
    const byUsername = await db.execute({
      sql: 'SELECT * FROM users WHERE username = ? LIMIT 1',
      args: [username],
    });

    if (byUsername.rows[0]) {
      return normalizeUserRow(byUsername.rows[0] as UserRow);
    }
  }

  return null;
}

export function isInstructorRole(role: Role): boolean {
  return role === 'ta' || role === 'professor';
}

export function canAccessStudentSection(user: AppUser, studentSection: string | null): boolean {
  if (user.role === 'professor') {
    return true;
  }

  if (user.role !== 'ta' || !studentSection) {
    return false;
  }

  return user.assignedSections.includes(studentSection);
}

export async function getServerAppUser(): Promise<{ user: AppUser | null; response?: NextResponse }> {
  const mockUser = await getMockAuthUserFromCookies();
  if (mockUser) {
    const hydrated = await lookupUserByIdentity(mockUser.id, mockUser.username);
    return {
      user: hydrated || {
        id: mockUser.id,
        username: mockUser.username,
        name: mockUser.name,
        role: mockUser.role,
        section: mockUser.section || null,
        assignedSections: mockUser.assignedSections || [],
        canvasUserId: null,
      },
    };
  }

  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as
    | {
        id?: string;
        email?: string | null;
        name?: string | null;
        role?: Role;
        section?: string;
        username?: string;
        assignedSections?: string[];
        canvasUserId?: string | null;
      }
    | undefined;

  if (!sessionUser?.id || !sessionUser.role) {
    return {
      user: null,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  const hydrated = await lookupUserByIdentity(sessionUser.id, sessionUser.username || sessionUser.email || null);
  if (hydrated) {
    return { user: hydrated };
  }

  return {
    user: {
      id: sessionUser.id,
      username: sessionUser.username || sessionUser.email || sessionUser.id,
      name: sessionUser.name || sessionUser.username || sessionUser.id,
      role: sessionUser.role,
      section: sessionUser.section || null,
      assignedSections: sessionUser.assignedSections || [],
      canvasUserId: sessionUser.canvasUserId || null,
    },
  };
}

export async function requireInstructorUser() {
  const { user, response } = await getServerAppUser();
  if (response || !user) {
    return { user: null, response };
  }

  if (!isInstructorRole(user.role)) {
    return {
      user: null,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    };
  }

  return { user };
}
