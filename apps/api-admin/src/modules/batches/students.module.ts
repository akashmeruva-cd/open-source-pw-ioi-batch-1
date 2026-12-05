import type { ApiModule } from '../../modules'
import { studentsRouter } from './batches.routes'

/** Owner: Team 10 — Admin Core & Batch Management. */
const studentsModule: ApiModule = {
  basePath: '/api/students',
  router: studentsRouter,
}

export default studentsModule
