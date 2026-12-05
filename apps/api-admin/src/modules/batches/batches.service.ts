import { HttpError } from '@repo/http/http-error'
import { and, desc, eq, getDb, getSupabaseAdmin, inArray } from '@repo/models/db'
import {
  assignments,
  auditLogs,
  batches,
  classSessions,
  enrollments,
  materials,
  profiles,
  subjects,
} from '@repo/models/schema'
import type {
  BulkCreateEnrollmentsInput,
  CreateBatchInput,
  CreateEnrollmentInput,
  CreateSubjectInput,
  ImportStudentsInput,
  SubjectListQuery,
  UpdateBatchInput,
  UpdateSubjectInput,
} from '@repo/validation/batches'

/**
 * Owner: Team 10 — Admin Core & Batch Management.
 *
 * Batches, subjects, enrollments and the CSV student import. Every destructive
 * action writes an audit_logs row.
 */

/** Postgres unique_violation / foreign_key_violation error codes. */
function pgCode(err: unknown): string | undefined {
  const e = err as { code?: string; cause?: { code?: string } }
  return e?.code ?? e?.cause?.code
}

async function audit(actorId: string, action: string, entity: string, entityId: string, meta = {}) {
  await getDb().insert(auditLogs).values({ actorId, action, entity, entityId, meta })
}

// ─── Batches ────────────────────────────────────────────────────────────────

export async function listBatches() {
  return getDb().select().from(batches).orderBy(desc(batches.createdAt))
}

export async function createBatch(input: CreateBatchInput) {
  try {
    const [row] = await getDb()
      .insert(batches)
      .values({ ...input, endDate: input.endDate ?? null })
      .returning()
    return row
  } catch (err) {
    if (pgCode(err) === '23505') throw HttpError.conflict('A batch with this name and year already exists')
    throw err
  }
}

export async function updateBatch(id: string, input: UpdateBatchInput) {
  try {
    const [row] = await getDb()
      .update(batches)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(batches.id, id))
      .returning()
    if (!row) throw HttpError.notFound('Batch not found')
    return row
  } catch (err) {
    if (pgCode(err) === '23505') throw HttpError.conflict('A batch with this name and year already exists')
    throw err
  }
}

/** Refuses while the batch still has subjects, enrollments or students. */
export async function deleteBatch(id: string, actorId: string) {
  const db = getDb()
  const [hasSubjects, hasEnrollments, hasStudents] = await Promise.all([
    db.select({ id: subjects.id }).from(subjects).where(eq(subjects.batchId, id)).limit(1),
    db.select({ id: enrollments.id }).from(enrollments).where(eq(enrollments.batchId, id)).limit(1),
    db.select({ id: profiles.id }).from(profiles).where(eq(profiles.batchId, id)).limit(1),
  ])
  if (hasSubjects.length || hasEnrollments.length || hasStudents.length) {
    throw HttpError.conflict('Cannot delete a batch that still has subjects, enrollments or students')
  }

  const [row] = await db.delete(batches).where(eq(batches.id, id)).returning()
  if (!row) throw HttpError.notFound('Batch not found')
  await audit(actorId, 'delete', 'batches', id, { name: row.name, year: row.year })
}

// ─── Subjects ───────────────────────────────────────────────────────────────

const subjectColumns = {
  id: subjects.id,
  name: subjects.name,
  code: subjects.code,
  batchId: subjects.batchId,
  facultyId: subjects.facultyId,
  credits: subjects.credits,
  createdAt: subjects.createdAt,
  updatedAt: subjects.updatedAt,
  facultyName: profiles.name,
  facultyEmail: profiles.email,
}

type SubjectRow = {
  [K in keyof typeof subjectColumns]: (typeof subjectColumns)[K]['_']['data'] | null
}

function toSubject(row: SubjectRow) {
  const { facultyName, facultyEmail, ...rest } = row
  return {
    ...rest,
    faculty:
      row.facultyId && facultyName
        ? { id: row.facultyId, name: facultyName, email: facultyEmail ?? '' }
        : null,
  }
}

export async function listSubjects(query: SubjectListQuery = {}) {
  const rows = await getDb()
    .select(subjectColumns)
    .from(subjects)
    .leftJoin(profiles, eq(profiles.id, subjects.facultyId))
    .where(query.batchId ? eq(subjects.batchId, query.batchId) : undefined)
    .orderBy(desc(subjects.createdAt))
  return rows.map(toSubject)
}

async function getSubject(id: string) {
  const [row] = await getDb()
    .select(subjectColumns)
    .from(subjects)
    .leftJoin(profiles, eq(profiles.id, subjects.facultyId))
    .where(eq(subjects.id, id))
    .limit(1)
  if (!row) throw HttpError.notFound('Subject not found')
  return toSubject(row)
}

async function assertFaculty(facultyId: string | null | undefined) {
  if (!facultyId) return
  const [row] = await getDb().select({ role: profiles.role }).from(profiles).where(eq(profiles.id, facultyId)).limit(1)
  if (!row || row.role !== 'FACULTY') throw HttpError.badRequest('facultyId must reference a FACULTY user')
}

function mapSubjectWriteError(err: unknown): never {
  if (pgCode(err) === '23505') throw HttpError.conflict('A subject with this code already exists in the batch')
  if (pgCode(err) === '23503') throw HttpError.badRequest('Unknown batch')
  throw err
}

export async function createSubject(input: CreateSubjectInput) {
  await assertFaculty(input.facultyId)
  try {
    const [row] = await getDb()
      .insert(subjects)
      .values({ ...input, facultyId: input.facultyId ?? null })
      .returning({ id: subjects.id })
    return getSubject(row!.id)
  } catch (err) {
    mapSubjectWriteError(err)
  }
}

export async function updateSubject(id: string, input: UpdateSubjectInput) {
  await assertFaculty(input.facultyId)
  let updated: { id: string } | undefined
  try {
    ;[updated] = await getDb()
      .update(subjects)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(subjects.id, id))
      .returning({ id: subjects.id })
  } catch (err) {
    mapSubjectWriteError(err)
  }
  if (!updated) throw HttpError.notFound('Subject not found')
  return getSubject(id)
}

/** Refuse-if-not-empty: a subject with any related records cannot be deleted. */
export async function deleteSubject(id: string, actorId: string) {
  const db = getDb()
  const related = await Promise.all(
    [enrollments, materials, classSessions, assignments].map((t) =>
      db.select({ id: t.id }).from(t).where(eq(t.subjectId, id)).limit(1),
    ),
  )
  if (related.some((r) => r.length > 0)) {
    throw HttpError.conflict(
      'Cannot delete subject because it has related records (enrollments, materials, sessions, or assignments).',
    )
  }

  const [row] = await db.delete(subjects).where(eq(subjects.id, id)).returning()
  if (!row) throw HttpError.notFound('Subject not found')
  await audit(actorId, 'delete', 'subjects', id, { code: row.code, batchId: row.batchId })
}

// ─── Enrollments ────────────────────────────────────────────────────────────

/** Every pair must be a STUDENT and a subject that belongs to the given batch. */
async function assertEnrollable(items: CreateEnrollmentInput[]) {
  const db = getDb()
  const studentIds = [...new Set(items.map((e) => e.studentId))]
  const subjectIds = [...new Set(items.map((e) => e.subjectId))]

  const students = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(and(inArray(profiles.id, studentIds), eq(profiles.role, 'STUDENT')))
  const okStudents = new Set(students.map((s) => s.id))
  const subjectRows = await db
    .select({ id: subjects.id, batchId: subjects.batchId })
    .from(subjects)
    .where(inArray(subjects.id, subjectIds))
  const subjectBatch = new Map(subjectRows.map((s) => [s.id, s.batchId]))

  for (const e of items) {
    if (!okStudents.has(e.studentId)) throw HttpError.badRequest(`Invalid student: ${e.studentId}`)
    if (subjectBatch.get(e.subjectId) !== e.batchId) {
      throw HttpError.badRequest(`Subject ${e.subjectId} does not belong to batch ${e.batchId}`)
    }
  }
}

export async function createEnrollment(input: CreateEnrollmentInput) {
  await assertEnrollable([input])
  try {
    const [row] = await getDb().insert(enrollments).values(input).returning()
    return row
  } catch (err) {
    if (pgCode(err) === '23505') throw HttpError.conflict('Student is already enrolled in this subject')
    throw err
  }
}

/** Duplicates are skipped rather than failing the whole batch. */
export async function bulkCreateEnrollments(input: BulkCreateEnrollmentsInput) {
  await assertEnrollable(input.enrollments)
  const inserted = await getDb()
    .insert(enrollments)
    .values(input.enrollments)
    .onConflictDoNothing()
    .returning({ id: enrollments.id })
  return { count: inserted.length, skipped: input.enrollments.length - inserted.length }
}

// ─── CSV student import ─────────────────────────────────────────────────────

/**
 * Creates STUDENT accounts for new emails and enrols them in every subject of
 * the batch. Accounts are created without a password: students set one via the
 * "Forgot password" flow. With `dryRun`, only reports what would happen.
 */
export async function importStudents(input: ImportStudentsInput, dryRun: boolean) {
  const db = getDb()

  const [batch] = await db.select({ id: batches.id }).from(batches).where(eq(batches.id, input.batchId)).limit(1)
  if (!batch) throw HttpError.notFound('Batch not found')

  // De-duplicate within the file (first row wins).
  const unique = [...new Map(input.students.map((s) => [s.email, s])).values()]
  const existing = await db
    .select({ email: profiles.email })
    .from(profiles)
    .where(inArray(profiles.email, unique.map((s) => s.email)))
  const existingEmails = new Set(existing.map((e) => e.email))
  const toCreate = unique.filter((s) => !existingEmails.has(s.email))
  const skippedEmails = [...existingEmails]
  const skipped = input.students.length - toCreate.length

  if (dryRun) {
    return { willCreate: toCreate.length, willSkip: skipped, skippedEmails }
  }

  const supabase = getSupabaseAdmin()
  const batchSubjects = await db.select({ id: subjects.id }).from(subjects).where(eq(subjects.batchId, input.batchId))
  const failed: { email: string; reason: string }[] = []
  let created = 0
  let enrollmentsCreated = 0

  for (const student of toCreate) {
    const { data, error } = await supabase.auth.admin.createUser({
      email: student.email,
      email_confirm: true,
      app_metadata: { role: 'STUDENT', batch_id: input.batchId },
    })
    if (error || !data.user) {
      failed.push({ email: student.email, reason: error?.message ?? 'Failed to create account' })
      continue
    }

    await db.insert(profiles).values({
      id: data.user.id,
      name: student.name,
      email: student.email,
      role: 'STUDENT',
      batchId: input.batchId,
    })
    created++

    if (batchSubjects.length > 0) {
      const rows = await db
        .insert(enrollments)
        .values(batchSubjects.map((s) => ({ studentId: data.user.id, subjectId: s.id, batchId: input.batchId })))
        .onConflictDoNothing()
        .returning({ id: enrollments.id })
      enrollmentsCreated += rows.length
    }
  }

  return { created, skipped, skippedEmails, failed, enrollmentsCreated }
}
