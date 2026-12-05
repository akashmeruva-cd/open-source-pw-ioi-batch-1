import type { Request, Response } from 'express'
import { currentUser } from '@repo/auth/middleware'
import type {
  BulkCreateEnrollmentsInput,
  CreateBatchInput,
  CreateEnrollmentInput,
  CreateSubjectInput,
  ImportStudentsInput,
  ImportStudentsQuery,
  SubjectListQuery,
  UpdateBatchInput,
  UpdateSubjectInput,
} from '@repo/validation/batches'
import * as service from './batches.service'

/** Owner: Team 10 — Admin Core & Batch Management. */

const id = (req: Request) => req.params.id as string

export async function listBatches(_req: Request, res: Response) {
  res.json(await service.listBatches())
}
export async function createBatch(req: Request, res: Response) {
  res.status(201).json(await service.createBatch(req.body as CreateBatchInput))
}
export async function updateBatch(req: Request, res: Response) {
  res.json(await service.updateBatch(id(req), req.body as UpdateBatchInput))
}
export async function deleteBatch(req: Request, res: Response) {
  await service.deleteBatch(id(req), currentUser(req).sub)
  res.status(204).end()
}

export async function listSubjects(req: Request, res: Response) {
  res.json(await service.listSubjects(req.query as SubjectListQuery))
}
export async function createSubject(req: Request, res: Response) {
  res.status(201).json(await service.createSubject(req.body as CreateSubjectInput))
}
export async function updateSubject(req: Request, res: Response) {
  res.json(await service.updateSubject(id(req), req.body as UpdateSubjectInput))
}
export async function deleteSubject(req: Request, res: Response) {
  await service.deleteSubject(id(req), currentUser(req).sub)
  res.status(204).end()
}

export async function createEnrollment(req: Request, res: Response) {
  res.status(201).json(await service.createEnrollment(req.body as CreateEnrollmentInput))
}
export async function bulkCreateEnrollments(req: Request, res: Response) {
  res.status(201).json(await service.bulkCreateEnrollments(req.body as BulkCreateEnrollmentsInput))
}

export async function importStudents(req: Request, res: Response) {
  const { dryRun } = req.query as unknown as ImportStudentsQuery
  const result = await service.importStudents(req.body as ImportStudentsInput, dryRun)
  res.status(dryRun ? 200 : 201).json(result)
}
