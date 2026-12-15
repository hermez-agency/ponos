import { InfoIcon, Loader2Icon, TriangleAlertIcon } from "lucide-react"
import type { ToasterProps } from "sonner"

import { Robot } from "@/components/console/robot"
import { Toaster } from "@/components/ui/sonner"
import { useTheme } from "@/hooks/use-theme"

/* The design system's Toaster, as it comes from the registry, and what the
 * console says to it: nothing about how a toast looks, only where it stands
 * and in which theme.
 *
 * The registry's draws its toasts dark; the console's follow the theme it is in.
 *
 * Above the button that opens the conversation (`talk-drawer.tsx`): a toast
 * that stays — "New version available" — took every click meant for it, and
 * covered the send button of the drawer once open. On a phone there is no
 * bubble, but the bottom bar is the navigation: above that instead.
 *
 * A toast that went well or badly wears the robot in that mood rather than a
 * tick or a cross — the sentence beside it still says which. The other three
 * are the registry's own: passing `icons` replaces its whole set. */
const ICONS: ToasterProps["icons"] = {
  info: <InfoIcon className="size-4" />,
  warning: <TriangleAlertIcon className="size-4" />,
  loading: <Loader2Icon className="size-4 animate-spin" />,
  success: <Robot state="success" size={20} />,
  error: <Robot state="error" size={20} />,
}

export function ConsoleToaster() {
  const { theme } = useTheme()
  return (
    <Toaster
      theme={theme as ToasterProps["theme"]}
      position="bottom-right"
      offset={{ bottom: "5rem" }}
      mobileOffset={{ bottom: "calc(var(--bottom-nav) + 1rem)" }}
      icons={ICONS}
    />
  )
}
