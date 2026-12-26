import { useEffect, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from './auth'
import { Button, ErrorState, Loading } from '../components/ui'
import type { Command, Workspace } from '../services/workspace'
import { demoService } from '../services/demo-workspace'
import { productionService, readProductionInbox } from '../services/supabase-workspace'

export function useBase() {
  return useLocation().pathname.startsWith('/demo') ? '/demo' : '/app'
}

function useWorkspaceIdentity() {
  const demo = useBase() === '/demo'
  const { session } = useAuth()
  const userId = session?.user.id
  return {
    demo,
    userId,
    queryKey: demo ? ['workspace-demo'] : ['workspace-production', userId],
  }
}

export function useWorkspace() {
  const { demo, userId, queryKey } = useWorkspaceIdentity()
  const service = demo ? demoService : productionService
  return useQuery({
    queryKey,
    queryFn: service.read,
    retry: false,
    enabled: demo || Boolean(userId),
    refetchInterval: demo ? false : 15_000,
    refetchIntervalInBackground: false,
  })
}

export const productionInboxKey = ['inbox-production'] as const

export function useLiveInbox(poll = false) {
  const { demo, userId } = useWorkspaceIdentity()
  return useQuery({
    queryKey: [...productionInboxKey, userId],
    queryFn: readProductionInbox,
    enabled: !demo && Boolean(userId),
    staleTime: 5_000,
    retry: false,
    refetchInterval: poll ? 15_000 : false,
    refetchIntervalInBackground: false,
  })
}

export function useWorkspaceUpdates() {
  const { demo } = useWorkspaceIdentity()
  const client = useQueryClient()
  useEffect(() => {
    if (!demo) return
    return demoService.subscribe?.(() => {
      void client.invalidateQueries({ queryKey: ['workspace-demo'] })
    })
  }, [demo, client])
}

export function useWorkspaceMutation() {
  const { demo, userId, queryKey } = useWorkspaceIdentity()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (command: Command) => (demo ? demoService : productionService).mutate(command),
    onSuccess: async (_result, command) => {
      if (!demo && command.type === 'readNotification') {
        await client.invalidateQueries({ queryKey: [...productionInboxKey, userId] })
        return
      }
      await client.invalidateQueries({
        queryKey,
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
