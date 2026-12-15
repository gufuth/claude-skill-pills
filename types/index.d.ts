export type Pill = {
  /** The skill as the engine named it (may carry a plugin: prefix). */
  skill: string
  /** Dedupe key: the name without any plugin: prefix. */
  key: string
  label: string
  color: string
  at: number
  via: 'prompt' | 'skill' | 'read'
  forked?: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'skill-pills': {
      turn: Shaped<Pill[]>
      session: Shaped<Pill[]>
      isDismissed: boolean
      rev: number
    }
  }
}
