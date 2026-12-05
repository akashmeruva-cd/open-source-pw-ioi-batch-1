import type { ApiModule } from '../../modules'
import { enrollmentsRouter } from './batches.routes'

/** Owner: Team 10 — Admin Core & Batch Management. */
const enrollmentsModule: ApiModule = {
  basePath: '/api/enrollments',
  router: enrollmentsRouter,
}

export default enrollmentsModule
