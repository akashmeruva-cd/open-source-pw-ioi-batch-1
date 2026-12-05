import { HttpError } from '@repo/http/http-error'
import { and, eq, getDb, getSupabaseAdmin, not, sql, desc } from '@repo/models/db'
import { profiles } from '@repo/models/schema'
import type { PublicUser } from '@repo/validation/auth'
import type { Role } from '@repo/validation/enums'
import type {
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
