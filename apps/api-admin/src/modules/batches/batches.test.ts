import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { getDb } from '@repo/models/db'
import { enrollments } from '@repo/models/schema'
import { createApp } from '../../app'
import { createTestProfile } from '../../test-utils/auth'

/** Owner: Team 10. Runs against the local Supabase Postgres (see ci.yml). */

const app = createApp()

async function newBatch(token: string) {
  const res = await request(app)
    .post('/api/batches')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: `Batch ${randomUUID().slice(0, 8)}`, year: 2026, program: 'B.Tech CSE', startDate: '2026-08-01' })
    .expect(201)
  return res.body as { id: string; name: string; year: number }
}

describe('batches', () => {
  it('ADMIN creates and lists batches', async () => {
    const admin = await createTestProfile('ADMIN')
    const batch = await newBatch(admin.token)

    const res = await request(app).get('/api/batches').set('Authorization', `Bearer ${admin.token}`).expect(200)
    expect(res.body.map((b: { id: string }) => b.id)).toContain(batch.id)
  })

  it('409s a duplicate name + year', async () => {
    const admin = await createTestProfile('ADMIN')
    const batch = await newBatch(admin.token)
    await request(app)
      .post('/api/batches')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: batch.name, year: batch.year, program: 'Other', startDate: '2026-08-01' })
      .expect(409)
  })

  it('FACULTY can read but not write', async () => {
    const faculty = await createTestProfile('FACULTY')
    await request(app).get('/api/batches').set('Authorization', `Bearer ${faculty.token}`).expect(200)
    await request(app)
      .post('/api/batches')
      .set('Authorization', `Bearer ${faculty.token}`)
      .send({ name: 'Nope', year: 2026, program: 'X', startDate: '2026-08-01' })
      .expect(403)
  })

  it('refuses to delete a batch that has subjects', async () => {
    const admin = await createTestProfile('ADMIN')
    const batch = await newBatch(admin.token)
    await request(app)
      .post('/api/subjects')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'Algorithms', code: 'CS201', batchId: batch.id })
      .expect(201)
    await request(app).delete(`/api/batches/${batch.id}`).set('Authorization', `Bearer ${admin.token}`).expect(409)
  })

  it('deletes an empty batch', async () => {
    const admin = await createTestProfile('ADMIN')
    const batch = await newBatch(admin.token)
    await request(app).delete(`/api/batches/${batch.id}`).set('Authorization', `Bearer ${admin.token}`).expect(204)
  })
})

describe('subjects', () => {
  it('returns faculty details and rejects a non-faculty facultyId', async () => {
    const admin = await createTestProfile('ADMIN')
    const faculty = await createTestProfile('FACULTY')
    const student = await createTestProfile('STUDENT')
    const batch = await newBatch(admin.token)

    const res = await request(app)
      .post('/api/subjects')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'Databases', code: 'CS301', batchId: batch.id, facultyId: faculty.profile.id })
      .expect(201)
    expect(res.body.faculty).toMatchObject({ id: faculty.profile.id, name: faculty.profile.name })

    await request(app)
      .post('/api/subjects')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'Networks', code: 'CS302', batchId: batch.id, facultyId: student.profile.id })
      .expect(400)
  })

  it('refuses to delete a subject with enrollments', async () => {
    const admin = await createTestProfile('ADMIN')
    const student = await createTestProfile('STUDENT')
    const batch = await newBatch(admin.token)
    const subject = await request(app)
      .post('/api/subjects')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'OS', code: 'CS303', batchId: batch.id })
      .expect(201)

    await request(app)
      .post('/api/enrollments')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ studentId: student.profile.id, subjectId: subject.body.id, batchId: batch.id })
      .expect(201)

    await request(app).delete(`/api/subjects/${subject.body.id}`).set('Authorization', `Bearer ${admin.token}`).expect(409)
  })
})

describe('enrollments', () => {
  it('409s a duplicate enrollment and skips duplicates in bulk', async () => {
    const admin = await createTestProfile('ADMIN')
    const student = await createTestProfile('STUDENT')
    const batch = await newBatch(admin.token)
    const subject = await request(app)
      .post('/api/subjects')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'Compilers', code: 'CS401', batchId: batch.id })
      .expect(201)
    const row = { studentId: student.profile.id, subjectId: subject.body.id, batchId: batch.id }

    await request(app).post('/api/enrollments').set('Authorization', `Bearer ${admin.token}`).send(row).expect(201)
    await request(app).post('/api/enrollments').set('Authorization', `Bearer ${admin.token}`).send(row).expect(409)

    const bulk = await request(app)
      .post('/api/enrollments/bulk')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ enrollments: [row] })
      .expect(201)
    expect(bulk.body).toEqual({ count: 0, skipped: 1 })
  })

  it('400s enrolling a non-student', async () => {
    const admin = await createTestProfile('ADMIN')
    const faculty = await createTestProfile('FACULTY')
    const batch = await newBatch(admin.token)
    const subject = await request(app)
      .post('/api/subjects')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'Graphics', code: 'CS402', batchId: batch.id })
      .expect(201)
    await request(app)
      .post('/api/enrollments')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ studentId: faculty.profile.id, subjectId: subject.body.id, batchId: batch.id })
      .expect(400)
    const rows = await getDb().select().from(enrollments)
    expect(rows.some((r) => r.studentId === faculty.profile.id)).toBe(false)
  })
})

describe('student import (dry run)', () => {
  it('reports existing emails as skipped without creating anything', async () => {
    const admin = await createTestProfile('ADMIN')
    const existing = await createTestProfile('STUDENT')
    const batch = await newBatch(admin.token)

    const res = await request(app)
      .post('/api/students/import?dryRun=true')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        batchId: batch.id,
        students: [
          { name: 'Existing', email: existing.profile.email },
          { name: 'New One', email: `new-${randomUUID()}@pwioi.com` },
        ],
      })
      .expect(200)
    expect(res.body).toMatchObject({ willCreate: 1, willSkip: 1, skippedEmails: [existing.profile.email] })
  })
})
