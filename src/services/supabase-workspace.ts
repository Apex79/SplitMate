import { supabase } from '../lib/supabase'
import { removeUnattachedExpenseBill, uploadExpenseBill } from './bill-storage'
import type { Notification, Workspace, WorkspaceService } from './workspace'

function client() {
  if (!supabase) throw new Error('The shared workspace is not configured for this build.')
  return supabase
}

function readable(error: { code?: string; message: string }) {
  if (error.code === 'PGRST202' || error.code === '42883')
    return new Error('Shared workspace setup is not installed. You can still try the demo.')
  return new Error(error.message)
}

export async function readProductionInbox() {
  const { data, error } = await client().rpc('splitmate_inbox_read')
  if (error) throw readable(error)
  return (data ?? []) as Notification[]
}

export const productionService: WorkspaceService = {
  async read() {
    const { data, error } = await client().rpc('splitmate_workspace_read')
    if (error) throw readable(error)
    return data as Workspace
  },
  async mutate(command) {
    const database = client()
    if (command.type === 'readNotification') {
      const { error } = await database.rpc('splitmate_inbox_mark_read', {
        p_id: command.id ?? null,
      })
      if (error) throw readable(error)
      return {}
    }
    if (
      command.type === 'setDebtMode' ||
      command.type === 'reserveGroupTransfer' ||
      command.type === 'updateGroupTransfer'
    ) {
      const { data, error } = await database.rpc('splitmate_group_debt_command', {
        p_group: command.groupId,
        p_action: command.type,
        p_data: command,
      })
      if (error) throw readable(error)
      return (data ?? {}) as { id?: string }
    }
    if (command.type === 'saveProfile')
      throw new Error('Save shared profile settings from the Profile page.')
    if (command.type === 'updateSettlement' && command.proof)
      throw new Error('Private payment-proof storage is not enabled for live groups yet.')

    if (command.type === 'saveExpense') {
      const bill = command.data.bill
        ? await uploadExpenseBill(
            command.data.bill,
            command.data.id ?? command.requestId,
            command.requestId,
          )
        : null
      const result = await database.rpc('splitmate_workspace_save_expense', {
        p_request: command.requestId,
        p_data: { ...command.data, bill },
      })
      if (result.error) {
        // A definitive application rejection can release a staged file. Do not delete
        // after an uncertain network failure, since the save may already have committed.
        if (bill && bill !== command.data.bill && /^(22|23|42|P0001)/.test(result.error.code))
          await removeUnattachedExpenseBill(bill).catch(() => undefined)
        throw readable(result.error)
      }
      const saved = (result.data ?? {}) as { id?: string; previousBill?: string }
      if (saved.previousBill)
        await removeUnattachedExpenseBill(saved.previousBill).catch(() => undefined)
      return { id: saved.id }
    }

    const result =
      command.type === 'updateSettlement'
        ? await database.rpc('splitmate_workspace_settlement', {
            p_id: command.id,
            p_status: command.status,
            p_reason: command.reason ?? null,
          })
        : command.type === 'cancelExpense'
          ? await database.rpc('splitmate_workspace_cancel', { p_id: command.id })
          : await database.rpc('splitmate_workspace_group', {
              p_action: command.type,
              p_id: 'id' in command ? (command.id ?? null) : null,
              p_data:
                'data' in command
                  ? command.data
                  : command.type === 'joinGroup'
                    ? { code: command.code }
                    : {},
            })
    if (result.error) throw readable(result.error)
    return (result.data ?? {}) as { id?: string }
  },
}
