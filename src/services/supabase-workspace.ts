import type { WorkspaceService } from './workspace'

const unavailable =
  'Shared expense data will be available after the approved Supabase tables, policies and transaction functions are connected.'
export const productionService: WorkspaceService = {
  async read() {
    throw new Error(unavailable)
  },
  async mutate() {
    throw new Error(unavailable)
  },
}
