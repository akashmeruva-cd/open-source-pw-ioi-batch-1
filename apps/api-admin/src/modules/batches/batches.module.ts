import type { ApiModule } from '../../modules'
import { batchesRouter } from './batches.routes'

/** Owner: Team 10 — Admin Core & Batch Management. */
const batchesModule: ApiModule = {
  basePath: '/api/batches',
  router: batchesRouter,
}

export default batchesModule
