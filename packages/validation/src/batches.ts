import { z } from 'zod'
import { uuidSchema } from './common'

/** Owner: Team 10 — Admin Core & Batch Management. */

export const createBatchSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100, 'Name is too long'),
  year: z.coerce.number().int().min(2000).max(2100),
  program: z.string().min(1, 'Program is required').max(100, 'Program is too long'),
  startDate: z.coerce.date(),
  endDate: z.coerce.date().nullable().optional(),
  isActive: z.boolean().default(true),
})
export type CreateBatchInput = z.infer<typeof createBatchSchema>

export const updateBatchSchema = createBatchSchema.partial()
export type UpdateBatchInput = z.infer<typeof updateBatchSchema>

export const createSubjectSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  code: z.string().min(1, 'Code is required').max(20),
  batchId: uuidSchema,
  facultyId: uuidSchema.nullable().optional(),
  credits: z.coerce.number().int().min(0).default(3),
})
export type CreateSubjectInput = z.infer<typeof createSubjectSchema>

export const updateSubjectSchema = createSubjectSchema.partial()
export type UpdateSubjectInput = z.infer<typeof updateSubjectSchema>

export const subjectListQuerySchema = z.object({
  batchId: uuidSchema.optional(),
})
export type SubjectListQuery = z.infer<typeof subjectListQuerySchema>

export const createEnrollmentSchema = z.object({
  studentId: uuidSchema,
  subjectId: uuidSchema,
  batchId: uuidSchema,
})
export type CreateEnrollmentInput = z.infer<typeof createEnrollmentSchema>

export const bulkCreateEnrollmentsSchema = z.object({
  enrollments: z.array(createEnrollmentSchema).min(1).max(5000),
})
export type BulkCreateEnrollmentsInput = z.infer<typeof bulkCreateEnrollmentsSchema>

export const importStudentRowSchema = z.object({
  name: z.string().min(1, 'Name is required').max(80),
  email: z.string().email('Invalid email format').toLowerCase(),
})
export type ImportStudentRowInput = z.infer<typeof importStudentRowSchema>

export const importStudentsSchema = z.object({
  batchId: uuidSchema,
  students: z.array(importStudentRowSchema).min(1, 'At least one student is required').max(1000),
})
export type ImportStudentsInput = z.infer<typeof importStudentsSchema>

export const importStudentsQuerySchema = z.object({
  dryRun: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
})
export type ImportStudentsQuery = z.infer<typeof importStudentsQuerySchema>

/** Route params for `/:id` endpoints. */
export const idParamsSchema = z.object({ id: uuidSchema })
