const EDITOR_CONTROLLED_KEYS = ['appearance', 'heading', 'layoutSettings'] as const

export const preserveEditorControlledFields = (
  existing: Record<string, unknown>,
  replacement: Record<string, unknown>,
): Record<string, unknown> => {
  const merged = { ...replacement }

  for (const key of EDITOR_CONTROLLED_KEYS) {
    if (existing[key] != null) {
      merged[key] = existing[key]
    }
  }

  return merged
}
