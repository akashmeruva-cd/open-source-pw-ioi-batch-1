import type { Request, Response } from 'express'
import { currentUser } from '@repo/auth/middleware'
import type {
  ChangeRoleInput,
  CreateUserInput,
  ResetPasswordInput,
  UpdateUserInput,
  UserListQuery,
} from '@repo/validation/users'
import * as service from './users.service'

/** Owner: Team 11 — Admin People, Roles & Audit. */

export async function listUsers(req: Request, res: Response) {
  res.json(await service.listUsers(req.query as unknown as UserListQuery))
}

export async function createUser(req: Request, res: Response) {
  res.status(201).json(await service.createUser(req.body as CreateUserInput))
}

export async function updateUser(req: Request, res: Response) {
  res.json(await service.updateUser(req.params.id as string, req.body as UpdateUserInput))
}

export async function resetPassword(req: Request, res: Response) {
  res.json(await service.resetPassword(req.params.id as string, req.body as ResetPasswordInput))
}

export async function changeRole(req: Request, res: Response) {
  const { sub } = currentUser(req)
  res.json(await service.changeRole(req.params.id as string, req.body as ChangeRoleInput, sub))
}

export async function deactivateUser(req: Request, res: Response) {
  const { sub } = currentUser(req)
  res.json(await service.setActive(req.params.id as string, false, sub))
}

export async function activateUser(req: Request, res: Response) {
  const { sub } = currentUser(req)
  res.json(await service.setActive(req.params.id as string, true, sub))
}
