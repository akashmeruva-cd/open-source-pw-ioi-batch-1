import { asc, eq, getDb } from '@repo/models/db'
import { enrollments, profiles, subjects } from '@repo/models/schema'

/** Owner: Team 10 — Admin Core & Batch Management. */

/** Subjects the student is enrolled in, with their faculty, sorted by name. */
export async function listSubjectsForStudent(studentId: string) {
  const rows = await getDb()
    .select({
      id: subjects.id,
      name: subjects.name,
      code: subjects.code,
      batchId: subjects.batchId,
      credits: subjects.credits,
      facultyId: subjects.facultyId,
      facultyName: profiles.name,
      facultyEmail: profiles.email,
    })
    .from(enrollments)
    .innerJoin(subjects, eq(subjects.id, enrollments.subjectId))
    .leftJoin(profiles, eq(profiles.id, subjects.facultyId))
    .where(eq(enrollments.studentId, studentId))
    .orderBy(asc(subjects.name))

  return rows.map(({ facultyName, facultyEmail, ...s }) => ({
    ...s,
    faculty: s.facultyId && facultyName ? { id: s.facultyId, name: facultyName, email: facultyEmail ?? '' } : null,
  }))
}
