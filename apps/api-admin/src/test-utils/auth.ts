import { createHmac, randomUUID } from 'node:crypto'
import { getDb } from '@repo/models/db'
import { profiles } from '@repo/models/schema'
import type { Role } from '@repo/validation/enums'

/** Signs a Supabase-shaped HS256 access token for tests (same as app.test.ts). */
export function signTestToken(payload: { sub: string; role: Role; email: string; batchId?: string | null }) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const body = Buffer.from(
    JSON.stringify({
      sub: payload.sub,
      email: payload.email,
      role: 'authenticated',
      app_metadata: { role: payload.role, batch_id: payload.batchId ?? null },
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString('base64url')
  const secret = process.env.SUPABASE_JWT_SECRET || 'test-jwt-secret-must-be-at-least-32-chars-long'
  const sig = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url')
  return `${header}.${body}.${sig}`
}

/** Inserts a profile row directly (no Supabase Auth user) and returns it with a token. */
export async function createTestProfile(role: Role = 'STUDENT', isActive = true) {
  const id = randomUUID()
  const [profile] = await getDb()
    .insert(profiles)
    .values({ id, name: `${role} user`, email: `${role.toLowerCase()}-${id}@pwioi.com`, role, isActive })
    .returning()
  if (!profile) throw new Error('failed to insert test profile')
  return { profile, token: signTestToken({ sub: id, role, email: profile.email }) }
}
