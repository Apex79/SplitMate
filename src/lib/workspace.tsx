import { useEffect, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation } from 'react-router-dom'
import { toast } from 'sonner'
import { Button, ErrorState, Loading } from '../components/ui'
import type { Command, Workspace } from '../services/workspace'
import { demoService } from '../services/demo-workspace'
import { productionService } from '../services/supabase-workspace'

export function useBase() {
  return useLocation().pathname.startsWith('/demo') ? '/demo' : '/app'
}

export function useWorkspace() {
  const demo = useBase() === '/demo'
  const service = demo ? demoService : productionService
  const key = demo ? 'workspace-demo' : 'workspace-production'
  return useQuery({ queryKey: [key], queryFn: service.read, retry: false })
}

export function useWorkspaceUpdates() {
  const demo = useBase() === '/demo'
  const client = useQueryClient()
  useEffect(() => {
    const service = demo ? demoService : productionService
    return service.subscribe?.(() => {
      void client.invalidateQueries({
        queryKey: [demo ? 'workspace-demo' : 'workspace-production'],
      })
    })
  }, [demo, client])
}

export function useWorkspaceMutation() {
  const demo = useBase() === '/demo'
  const client = useQueryClient()
  return useMutation({
    mutationFn: (command: Command) => (demo ? demoService : productionService).mutate(command),
    onSuccess: async () => {
      await client.invalidateQueries({
        queryKey: [demo ? 'workspace-demo' : 'workspace-production'],
      })
    },
    onError: (error) => toast.error(error.message),
  })
}

export function WorkspaceData({ children }: { children: (state: Workspace) => ReactNode }) {
  const query = useWorkspace()
  const base = useBase()
  if (query.isPending) return <Loading />
  if (query.isError)
    return (
      <div className="form-stack">
        <ErrorState message={query.error.message} retry={() => void query.refetch()} />
        {base === '/app' && (
          <div>
            <Button asChild variant="outline">
              <Link to="/demo">Open the app demo</Link>
            </Button>
          </div>
        )}
      </div>
    )
  return children(query.data)
}
