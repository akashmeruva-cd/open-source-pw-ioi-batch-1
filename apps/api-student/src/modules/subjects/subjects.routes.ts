import { Router } from 'express'
import { requireAuth } from '@repo/auth/middleware'
import { asyncHandler } from '@repo/http/async-handler'
import * as controller from './subjects.controller'

/** Owner: Team 10 — Admin Core & Batch Management. */
export const subjectsRouter: Router = Router()

subjectsRouter.get('/me', requireAuth, asyncHandler(controller.getMySubjects))
