import { copyFile, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import sharp from 'sharp'

const assetsDir = fileURLToPath(new URL('../assets/', import.meta.url))
const mark = await readFile(path.join(assetsDir, 'wanderwheel-mark.svg'))
const adaptiveMark = await readFile(path.join(assetsDir, 'wanderwheel-adaptive.svg'))
const icon = await sharp(mark).resize(1024, 1024).png().toBuffer()

await sharp({
  create: {
    width: 1024,
    height: 1024,
    channels: 4,
    background: '#a83f21',
  },
})
  .composite([{ input: icon }])
  .png()
  .toFile(path.join(assetsDir, 'icon.png'))

await sharp(mark).resize(1024, 1024).png().toFile(path.join(assetsDir, 'splash-icon.png'))
await sharp(mark).resize(48, 48).png().toFile(path.join(assetsDir, 'favicon.png'))
await sharp(adaptiveMark)
  .resize(1024, 1024)
  .png()
  .toFile(path.join(assetsDir, 'adaptive-icon.png'))

console.log('Generated 1024px app, splash, and adaptive icons plus the 48px favicon.')
