// tsc emits only code; runtime assets (PDF fonts) must be placed next to the compiled modules.
import { cpSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

cpSync(
  fileURLToPath(new URL('../src/assets', import.meta.url)),
  fileURLToPath(new URL('../dist/src/assets', import.meta.url)),
  { recursive: true },
)
