export async function clearSessionData(deps: {
  clearToken: () => Promise<void>
  clearDemo?: () => Promise<void>
}): Promise<void> {
  await deps.clearToken()
  if (deps.clearDemo) {
    await deps.clearDemo()
  }
}
