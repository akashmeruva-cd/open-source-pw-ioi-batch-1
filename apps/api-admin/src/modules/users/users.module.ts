import type { ApiModule } from '../../modules'
import { usersRouter } from './users.routes'

/** Owner: Team 11 — Admin People, Roles & Audit. */
const usersModule: ApiModule = {
  basePath: '/api/users',
  router: usersRouter,
}

export default usersModule
