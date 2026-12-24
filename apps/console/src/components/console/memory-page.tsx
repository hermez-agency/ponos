import { Worded } from "@/lib/i18n"
import { settingsFrench } from "@/lib/settings-store"

import { MemoryList } from "./memory-list"

/* Context → Memory: the memory of every project, the scope a filter among others. */
export function MemoryPage() {
  return (
    <Worded words={settingsFrench}>
      <MemoryList />
    </Worded>
  )
}
