import { connection } from 'next/server'

export const shouldSkipDockerStaticGeneration =
  process.env.PAYLOAD_SKIP_DB_STATIC_GENERATION === 'true'

export const skipDockerStaticGeneration = async () => {
  if (!shouldSkipDockerStaticGeneration) return

  await connection()
}
