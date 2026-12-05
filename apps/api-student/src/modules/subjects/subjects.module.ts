import type { ApiModule } from '../../modules'
import { subjectsRouter } from './subjects.routes'

/** Owner: Team 10 — Admin Core & Batch Management. */
const subjectsModule: ApiModule = {
  basePath: '/api/subjects',
  router: subjectsRouter,
}

export default subjectsModule
