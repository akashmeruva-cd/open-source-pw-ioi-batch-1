import { Router } from 'express'
import { requireRole } from '@repo/auth/middleware'
import { asyncHandler } from '@repo/http/async-handler'
import { validate } from '@repo/http/validate'
import {
  changeRoleSchema,
  createUserSchema,
  resetPasswordSchema,
  updateUserSchema,
  userIdParamsSchema,
  userListQuerySchema,
} from '@repo/validation/users'
import * as controller from './users.controller'

/**
 * Owner: Team 11 — Admin People, Roles & Audit.
 *
 * The app-level gate already requires ADMIN or FACULTY; managing accounts is
 * ADMIN-only, so tighten it here.
 */
export const usersRouter: Router = Router()

usersRouter.use(requireRole('ADMIN'))

usersRouter.get('/', validate(userListQuerySchema, 'query'), asyncHandler(controller.listUsers))
usersRouter.post('/', validate(createUserSchema), asyncHandler(controller.createUser))
usersRouter.patch(
  '/:id',
  validate(userIdParamsSchema, 'params'),
  validate(updateUserSchema),
  asyncHandler(controller.updateUser),
)
usersRouter.post(
  '/:id/reset-password',
  validate(userIdParamsSchema, 'params'),
  validate(resetPasswordSchema),
  asyncHandler(controller.resetPassword),
)
usersRouter.post(
  '/:id/role',
  validate(userIdParamsSchema, 'params'),
  validate(changeRoleSchema),
  asyncHandler(controller.changeRole),
)
usersRouter.post(
  '/:id/deactivate',
  validate(userIdParamsSchema, 'params'),
  asyncHandler(controller.deactivateUser),
)
usersRouter.post(
  '/:id/activate',
  validate(userIdParamsSchema, 'params'),
  asyncHandler(controller.activateUser),
)
