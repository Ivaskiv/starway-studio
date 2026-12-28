import { Navigate, useLocation } from 'react-router-dom'

export const MINIAPP_ENTRY_TARGET = '/miniapp/zoom-calendar'

/** Bot buttons open `/miniapp?startapp=<target>`: keep the query so the layout can route to the target screen. */
export function MiniAppEntryRedirect() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: MINIAPP_ENTRY_TARGET, search }} replace />
}
