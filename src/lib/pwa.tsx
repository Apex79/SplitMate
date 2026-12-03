import { useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { toast } from 'sonner'

export function PwaUpdates() {
  const {
    needRefresh: [refresh, setRefresh],
    updateServiceWorker,
  } = useRegisterSW()
  useEffect(() => {
    if (!refresh) return
    const id = toast('A SplitMate update is available', {
      duration: Infinity,
      action: { label: 'Reload', onClick: () => void updateServiceWorker(true) },
      cancel: { label: 'Later', onClick: () => setRefresh(false) },
    })
    return () => {
      toast.dismiss(id)
    }
  }, [refresh, setRefresh, updateServiceWorker])
  return null
}
