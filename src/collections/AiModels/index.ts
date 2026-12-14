import type { CollectionConfig } from 'payload'
import { adminOnly } from '@/access/adminOnly'
import { encryptAIModelAPIKey } from '@/lib/aiModelCredentials'

export const AiModels: CollectionConfig = {
  slug: 'ai-models',
  labels: { singular: 'AI Model', plural: 'AI Models' },
  access: { admin: adminOnly, create: adminOnly, delete: adminOnly, read: adminOnly, update: adminOnly },
  admin: { group: 'Tools', useAsTitle: 'name', defaultColumns: ['name', 'modelID', 'enabled', 'isDefault'] },
  hooks: {
    beforeChange: [({ data }) => {
      if (data?.clearApiKey === true) {
        data.apiKeyEncrypted = null
        delete data.clearApiKey
      } else if (typeof data?.apiKey === 'string') {
        const apiKey = data.apiKey.trim()
        if (apiKey) data.apiKeyEncrypted = encryptAIModelAPIKey(apiKey)
        delete data.apiKey
      }
      return data
    }],
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    { name: 'baseURL', type: 'text', required: true, defaultValue: 'https://api.openai.com/v1', admin: { description: 'OpenAI-compatible API base URL, ending in /v1.' } },
    { name: 'modelID', type: 'text', required: true },
    { name: 'endpointPath', type: 'text', admin: { description: 'Optional API path override. Leave blank to use the standard endpoint for the selected capability.' } },
    { name: 'apiKey', type: 'text', admin: { description: 'Enter a key to replace the stored key. It is encrypted before storage and will be blank when you reopen this record.' } },
    { name: 'apiKeyEncrypted', type: 'text', access: { read: () => false, update: adminOnly }, admin: { hidden: true } },
    { name: 'apiKeyEnvVar', type: 'text', defaultValue: 'OPENAI_API_KEY', admin: { description: 'Optional server environment variable for this model. Used when no stored API key is present.' } },
    { name: 'clearApiKey', type: 'checkbox', label: 'Clear Stored API Key', admin: { description: 'Clear the stored key and use the configured API key environment variable instead.' } },
    { name: 'supportsText', type: 'checkbox', defaultValue: true },
    { name: 'supportsVision', type: 'checkbox', defaultValue: true },
    { name: 'supportsSpeech', type: 'checkbox', defaultValue: false },
    { name: 'supportsStructuredOutput', type: 'checkbox', defaultValue: false },
    { name: 'supportsSpeechInstructions', type: 'checkbox', defaultValue: true },
    { name: 'supportedVoices', type: 'text', hasMany: true, admin: { description: 'Optional supported voices. Leave empty to allow any voice ID.' } },
    { name: 'supportedAudioFormats', type: 'select', hasMany: true, options: ['wav', 'mp3', 'opus', 'aac', 'flac'], defaultValue: ['wav'] },
    { name: 'enabled', type: 'checkbox', defaultValue: true },
    { name: 'isDefault', type: 'checkbox', defaultValue: false },
    { name: 'defaultVoice', type: 'text', defaultValue: 'alloy' },
    { name: 'defaultSpeechInstructions', type: 'textarea' },
    { name: 'defaultPrompt', type: 'textarea' },
  ],
}
