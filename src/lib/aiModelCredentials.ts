import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

const ENCRYPTED_PREFIX = 'enc:v1:'

const encryptionKey = () => {
  const secret = process.env.PAYLOAD_SECRET
  if (!secret) throw new Error('PAYLOAD_SECRET is not configured; AI model keys cannot be encrypted or decrypted.')
  return createHash('sha256').update(`ai-model-api-key:${secret}`).digest()
}

export const encryptAIModelAPIKey = (apiKey: string) => {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const ciphertext = Buffer.concat([cipher.update(apiKey, 'utf8'), cipher.final()])
  return `${ENCRYPTED_PREFIX}${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${ciphertext.toString('base64url')}`
}

export const decryptAIModelAPIKey = (encrypted: string) => {
  if (!encrypted.startsWith(ENCRYPTED_PREFIX)) throw new Error('Stored AI model API key is not encrypted with a supported format.')
  const [iv, authTag, ciphertext] = encrypted.slice(ENCRYPTED_PREFIX.length).split('.')
  if (!iv || !authTag || !ciphertext) throw new Error('Stored AI model API key is invalid.')
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64url'))
  decipher.setAuthTag(Buffer.from(authTag, 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8')
}

export const resolveAIModelAPIKey = (apiKey?: string | null, apiKeyEnvVar?: string | null) => {
  if (apiKey) {
    const decrypted = decryptAIModelAPIKey(apiKey).trim()
    if (decrypted) return decrypted
  }

  const envVar = apiKeyEnvVar?.trim()
  const environmentKey = envVar ? process.env[envVar]?.trim() : undefined
  if (environmentKey) return environmentKey

  if (envVar) throw new Error(`Set ${envVar} on the server or enter an API key in the AI Model record.`)
  throw new Error('Enter an API key in the AI Model record or configure an API key environment variable.')
}
