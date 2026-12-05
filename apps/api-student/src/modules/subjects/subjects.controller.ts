import type { Request, Response } from 'express'
import { currentUser } from '@repo/auth/middleware'
import { listSubjectsForStudent } from './subjects.service'

/** Owner: Team 10. The student id comes from the verified token only. */
export async function getMySubjects(req: Request, res: Response) {
  res.json(await listSubjectsForStudent(currentUser(req).sub))
}
