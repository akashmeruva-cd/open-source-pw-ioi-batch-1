import { Router } from 'express'
import { requireRole } from '@repo/auth/middleware'
import { asyncHandler } from '@repo/http/async-handler'
import { validate } from '@repo/http/validate'
import {
  bulkCreateEnrollmentsSchema,
  createBatchSchema,
  createEnrollmentSchema,
  createSubjectSchema,
  idParamsSchema,
  importStudentsQuerySchema,
  importStudentsSchema,
  subjectListQuerySchema,
  updateBatchSchema,
  updateSubjectSchema,
} from '@repo/validation/batches'
import * as c from './batches.controller'

/**
 * Owner: Team 10 — Admin Core & Batch Management.
 *
 * Mounted behind the app-level ADMIN/FACULTY gate. Writes are ADMIN-only.
 */
const adminOnly = requireRole('ADMIN')
const params = validate(idParamsSchema, 'params')

export const batchesRouter: Router = Router()
batchesRouter.get('/', asyncHandler(c.listBatches))
batchesRouter.post('/', adminOnly, validate(createBatchSchema), asyncHandler(c.createBatch))
batchesRouter.patch('/:id', adminOnly, params, validate(updateBatchSchema), asyncHandler(c.updateBatch))
batchesRouter.delete('/:id', adminOnly, params, asyncHandler(c.deleteBatch))

export const subjectsRouter: Router = Router()
subjectsRouter.get('/', validate(subjectListQuerySchema, 'query'), asyncHandler(c.listSubjects))
subjectsRouter.post('/', adminOnly, validate(createSubjectSchema), asyncHandler(c.createSubject))
subjectsRouter.patch('/:id', adminOnly, params, validate(updateSubjectSchema), asyncHandler(c.updateSubject))
subjectsRouter.delete('/:id', adminOnly, params, asyncHandler(c.deleteSubject))

export const enrollmentsRouter: Router = Router()
enrollmentsRouter.post('/', adminOnly, validate(createEnrollmentSchema), asyncHandler(c.createEnrollment))
enrollmentsRouter.post('/bulk', adminOnly, validate(bulkCreateEnrollmentsSchema), asyncHandler(c.bulkCreateEnrollments))

export const studentsRouter: Router = Router()
studentsRouter.post(
  '/import',
  adminOnly,
  validate(importStudentsQuerySchema, 'query'),
  validate(importStudentsSchema),
  asyncHandler(c.importStudents),
)
