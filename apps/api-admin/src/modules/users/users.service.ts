import { HttpError } from '@repo/http/http-error'
import { and, eq, getDb, getSupabaseAdmin, not, sql, desc } from '@repo/models/db'
import { auditLogs, authTokens, profiles } from '@repo/models/schema'
import type { PublicUser } from '@repo/validation/auth'
import type { Role } from '@repo/validation/enums'
import type {
  ChangeRoleInput,
  CreateUserInput,
  ResetPasswordInput,
  UpdateUserInput,
  UserListQuery,
} from '@repo/validation/users'

/**
 * Owner: Team 11 — Admin People, Roles & Audit.
 *
 * Accounts live in two places: Supabase Auth (credentials + `app_metadata`,
 * which is what ends up in the JWT) and our `profiles` table (app fields).
 * Every write here keeps the two in step.
 */

type ProfileRow = typeof profiles.$inferSelect

export type AdminUser = PublicUser & { isActive: boolean; createdAt: string }

export function toAdminUser(row: ProfileRow): AdminUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role as Role,
    batchId: row.batchId,
    avatarUrl: row.avatarUrl,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function getProfileOrThrow(id: string): Promise<ProfileRow> {
  const [row] = await getDb().select().from(profiles).where(eq(profiles.id, id)).limit(1)
  if (!row) throw HttpError.notFound('User not found')
  return row
}

export async function listUsers(query: UserListQuery) {
  const db = getDb()
  const filters = [
    query.role ? eq(profiles.role, query.role) : undefined,
    query.batchId ? eq(profiles.batchId, query.batchId) : undefined,
    query.isActive !== undefined ? eq(profiles.isActive, query.isActive) : undefined,
  ].filter((f) => f !== undefined)
  const where = filters.length ? and(...filters) : undefined
  const offset = (query.page - 1) * query.limit

  const [rows, totals] = await Promise.all([
    db
      .select()
      .from(profiles)
      .where(where)
      .orderBy(desc(profiles.createdAt))
      .limit(query.limit)
      .offset(offset),
    db.select({ total: sql<number>`count(*)::int` }).from(profiles).where(where),
  ])
  const total = totals[0]?.total ?? 0

  return {
    items: rows.map(toAdminUser),
    page: query.page,
    limit: query.limit,
    total,
    hasMore: offset + rows.length < total,
  }
}

export async function createUser(input: CreateUserInput): Promise<AdminUser> {
  const db = getDb()
  const supabase = getSupabaseAdmin()

  const existing = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.email, input.email)).limit(1)
  if (existing.length > 0) throw HttpError.conflict('Email is already in use')

  const { data, error } = await supabase.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    app_metadata: { role: input.role, batch_id: input.batchId ?? null },
  })
  if (error || !data.user) {
    throw new HttpError(500, 'INTERNAL_ERROR', error?.message ?? 'Failed to create user')
  }

  const [row] = await db
    .insert(profiles)
    .values({
      id: data.user.id,
      name: input.name,
      email: input.email,
      role: input.role,
      batchId: input.batchId ?? null,
      avatarUrl: input.avatarUrl ?? null,
      isActive: input.isActive,
    })
    .returning()
  if (!row) throw new HttpError(500, 'INTERNAL_ERROR', 'Failed to create profile')

  return toAdminUser(row)
}

export async function updateUser(id: string, input: UpdateUserInput): Promise<AdminUser> {
  const db = getDb()
  const current = await getProfileOrThrow(id)

  if (input.email !== undefined && input.email !== current.email) {
    const clash = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(and(eq(profiles.email, input.email), not(eq(profiles.id, id))))
      .limit(1)
    if (clash.length > 0) throw HttpError.conflict('Email is already in use')
  }

  const authUpdate: { email?: string; app_metadata?: Record<string, unknown> } = {}
  if (input.email !== undefined && input.email !== current.email) authUpdate.email = input.email
  if (input.batchId !== undefined) {
    authUpdate.app_metadata = { role: current.role, batch_id: input.batchId }
  }
  if (Object.keys(authUpdate).length > 0) {
    const { error } = await getSupabaseAdmin().auth.admin.updateUserById(id, authUpdate)
    if (error) throw new HttpError(500, 'INTERNAL_ERROR', error.message)
  }

  const [row] = await db
    .update(profiles)
    .set({
      ...(input.name !== undefined && { name: input.name }),
      ...(input.email !== undefined && { email: input.email }),
      ...(input.batchId !== undefined && { batchId: input.batchId }),
      ...(input.avatarUrl !== undefined && { avatarUrl: input.avatarUrl }),
      updatedAt: new Date(),
    })
    .where(eq(profiles.id, id))
    .returning()
  if (!row) throw HttpError.notFound('User not found')

  return toAdminUser(row)
}

export async function resetPassword(id: string, input: ResetPasswordInput): Promise<AdminUser> {
  const row = await getProfileOrThrow(id)
  const { error } = await getSupabaseAdmin().auth.admin.updateUserById(id, {
    password: input.password,
  })
  if (error) throw new HttpError(500, 'INTERNAL_ERROR', error.message)
  return toAdminUser(row)
}

// ─── Role & status management (from #159) ──────────────────────────────────

/** Supabase ban length used for deactivated accounts (~100 years). */
const DEACTIVATED_BAN = '876000h'

async function audit(actorId: string, action: string, targetId: string, meta: Record<string, unknown>) {
  await getDb().insert(auditLogs).values({ actorId, action, entity: 'profiles', entityId: targetId, meta })
}

function assertNotSelf(actorId: string, targetId: string, what: string) {
  if (actorId === targetId) throw HttpError.badRequest(`You cannot ${what} your own account`)
}

export async function changeRole(targetId: string, input: ChangeRoleInput, actorId: string): Promise<AdminUser> {
  assertNotSelf(actorId, targetId, 'change the role of')
  const current = await getProfileOrThrow(targetId)

  // The role in the JWT comes from app_metadata, so it must change there too.
  const { error } = await getSupabaseAdmin().auth.admin.updateUserById(targetId, {
    app_metadata: { role: input.role, batch_id: current.batchId },
  })
  if (error) throw new HttpError(500, 'INTERNAL_ERROR', error.message)

  const [row] = await getDb()
    .update(profiles)
    .set({ role: input.role, updatedAt: new Date() })
    .where(eq(profiles.id, targetId))
    .returning()
  if (!row) throw HttpError.notFound('User not found')

  await audit(actorId, 'role_change', targetId, { from: current.role, to: input.role })
  return toAdminUser(row)
}

export async function setActive(targetId: string, isActive: boolean, actorId: string): Promise<AdminUser> {
  if (!isActive) assertNotSelf(actorId, targetId, 'deactivate')
  await getProfileOrThrow(targetId)

  // Banning blocks sign-in and token refresh; existing access tokens expire on their own.
  const { error } = await getSupabaseAdmin().auth.admin.updateUserById(targetId, {
    ban_duration: isActive ? 'none' : DEACTIVATED_BAN,
  })
  if (error) throw new HttpError(500, 'INTERNAL_ERROR', error.message)

  const db = getDb()
  const [row] = await db
    .update(profiles)
    .set({ isActive, updatedAt: new Date() })
    .where(eq(profiles.id, targetId))
    .returning()
  if (!row) throw HttpError.notFound('User not found')

  if (!isActive) {
    await db.delete(authTokens).where(and(eq(authTokens.userId, targetId), eq(authTokens.type, 'REFRESH')))
  }

  await audit(actorId, isActive ? 'activate' : 'deactivate', targetId, {})
  return toAdminUser(row)
}
