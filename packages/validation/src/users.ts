import { z } from 'zod'
import { paginationQuerySchema, uuidSchema } from './common'
import { roleSchema } from './enums'

/** Owner: Team 11 — Admin People, Roles & Audit. */

/** Query strings arrive as text, so "false" must not coerce to `true`. */
const booleanQuerySchema = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true')

export const userListQuerySchema = paginationQuerySchema.extend({
  role: roleSchema.optional(),
  batchId: uuidSchema.optional(),
  isActive: booleanQuerySchema.optional(),
})
export type UserListQuery = z.infer<typeof userListQuerySchema>

export const createUserSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email().toLowerCase(),
  password: z.string().min(8).max(128),
  role: roleSchema,
  batchId: uuidSchema.optional().nullable(),
  avatarUrl: z.string().url().optional().nullable(),
  isActive: z.boolean().optional().default(true),
})
export type CreateUserInput = z.infer<typeof createUserSchema>

export const updateUserSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  email: z.string().email().toLowerCase().optional(),
  batchId: uuidSchema.optional().nullable(),
  avatarUrl: z.string().url().optional().nullable(),
})
export type UpdateUserInput = z.infer<typeof updateUserSchema>

export const resetPasswordSchema = z.object({
  password: z.string().min(8).max(128),
})
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>

export const userIdParamsSchema = z.object({
  id: uuidSchema,
})
export type UserIdParams = z.infer<typeof userIdParamsSchema>

export const changeRoleSchema = z.object({
  role: roleSchema,
})
export type ChangeRoleInput = z.infer<typeof changeRoleSchema>
