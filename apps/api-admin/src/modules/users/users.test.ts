import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../../app'
import { createTestProfile } from '../../test-utils/auth'

/**
 * Owner: Team 11. Runs against the local Supabase Postgres (see ci.yml).
 * Paths that call Supabase Auth admin APIs are not exercised here because CI
 * uses a placeholder service-role key.
 */

const app = createApp()

describe('GET /api/users', () => {
  it('lists users with pagination metadata and no credential fields', async () => {
    const admin = await createTestProfile('ADMIN')
    await createTestProfile('STUDENT')

    const res = await request(app)
      .get('/api/users?limit=100')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200)

    expect(res.body.items.length).toBeGreaterThanOrEqual(2)
    expect(res.body).toMatchObject({ page: 1, limit: 100 })
    for (const user of res.body.items) {
      expect(user).not.toHaveProperty('passwordHash')
      expect(user).toHaveProperty('isActive')
    }
  })

  it('filters by role and isActive=false', async () => {
    const admin = await createTestProfile('ADMIN')
    const inactive = await createTestProfile('STUDENT', false)

    const byRole = await request(app)
      .get('/api/users?role=STUDENT&limit=100')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200)
    for (const user of byRole.body.items) expect(user.role).toBe('STUDENT')

    const byInactive = await request(app)
      .get('/api/users?isActive=false&limit=100')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200)
    for (const user of byInactive.body.items) expect(user.isActive).toBe(false)
    expect(byInactive.body.items.map((u: { id: string }) => u.id)).toContain(inactive.profile.id)
  })

  it('403s FACULTY — user management is ADMIN-only', async () => {
    const faculty = await createTestProfile('FACULTY')
    await request(app).get('/api/users').set('Authorization', `Bearer ${faculty.token}`).expect(403)
  })

  it('403s STUDENT', async () => {
    const student = await createTestProfile('STUDENT')
    await request(app).get('/api/users').set('Authorization', `Bearer ${student.token}`).expect(403)
  })
})

describe('POST /api/users', () => {
  it('422s an invalid body', async () => {
    const admin = await createTestProfile('ADMIN')
    await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'X', email: 'not-an-email', password: 'short', role: 'ROOT' })
      .expect(422)
  })

  it('409s a duplicate email', async () => {
    const admin = await createTestProfile('ADMIN')
    const existing = await createTestProfile('STUDENT')
    await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'Dup User', email: existing.profile.email, password: 'long-enough-pw', role: 'STUDENT' })
      .expect(409)
  })
})

describe('PATCH /api/users/:id', () => {
  it('updates the name', async () => {
    const admin = await createTestProfile('ADMIN')
    const student = await createTestProfile('STUDENT')
    const res = await request(app)
      .patch(`/api/users/${student.profile.id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'Renamed Student' })
      .expect(200)
    expect(res.body.name).toBe('Renamed Student')
  })

  it('404s an unknown user', async () => {
    const admin = await createTestProfile('ADMIN')
    await request(app)
      .patch(`/api/users/${randomUUID()}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'Nobody Here' })
      .expect(404)
  })

  it('422s a non-UUID id', async () => {
    const admin = await createTestProfile('ADMIN')
    await request(app)
      .patch('/api/users/not-a-uuid')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'Whatever' })
      .expect(422)
  })
})

describe('role & status guards', () => {
  it('400s an admin changing their own role', async () => {
    const admin = await createTestProfile('ADMIN')
    const res = await request(app)
      .post(`/api/users/${admin.profile.id}/role`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'STUDENT' })
      .expect(400)
    expect(res.body.error.code).toBeDefined()
  })

  it('400s an admin deactivating themselves', async () => {
    const admin = await createTestProfile('ADMIN')
    await request(app)
      .post(`/api/users/${admin.profile.id}/deactivate`)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(400)
  })

  it('422s an unknown role', async () => {
    const admin = await createTestProfile('ADMIN')
    const student = await createTestProfile('STUDENT')
    await request(app)
      .post(`/api/users/${student.profile.id}/role`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'SUPERUSER' })
      .expect(422)
  })

  it('404s deactivating an unknown user', async () => {
    const admin = await createTestProfile('ADMIN')
    await request(app)
      .post(`/api/users/${randomUUID()}/deactivate`)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(404)
  })

  it('403s FACULTY changing roles', async () => {
    const faculty = await createTestProfile('FACULTY')
    const student = await createTestProfile('STUDENT')
    await request(app)
      .post(`/api/users/${student.profile.id}/role`)
      .set('Authorization', `Bearer ${faculty.token}`)
      .send({ role: 'ADMIN' })
      .expect(403)
  })
})
