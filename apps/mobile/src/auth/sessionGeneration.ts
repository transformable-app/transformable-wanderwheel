let generation = 0
const listeners = new Set<() => void>()

export function sessionGeneration(): number {
  return generation
}

export function invalidateSessionGeneration(): number {
  generation += 1
  for (const listener of listeners) {
    listener()
  }
  return generation
}

export function subscribeSessionChanges(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
