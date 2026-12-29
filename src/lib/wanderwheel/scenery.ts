import { z } from 'zod'

export const sceneryOptions = {
  terrain: ['plains', 'hills', 'mountains', 'desert', 'cliffs'],
  horizon: ['flat', 'ridges', 'peaks', 'mesas', 'sea-stacks'],
  water: ['none', 'lake', 'ocean', 'river'],
  vegetation: ['none', 'pines', 'palms', 'hardwoods', 'cactus', 'scrub', 'grass'],
  architecture: ['none', 'skyline', 'small-town', 'cabins', 'farmland'],
  accent: [
    'none',
    'bridge',
    'lighthouse',
    'windmill',
    'pier',
    'rock-arch',
    'water-tower',
    'gateway-arch',
    'space-needle',
  ],
  palette: ['alpine', 'coastal', 'red-rock', 'prairie', 'evergreen', 'urban'],
} as const

export const scenerySchema = z.object({
  terrain: z.enum(sceneryOptions.terrain),
  horizon: z.enum(sceneryOptions.horizon),
  water: z.enum(sceneryOptions.water),
  vegetation: z.enum(sceneryOptions.vegetation),
  architecture: z.enum(sceneryOptions.architecture),
  accent: z.enum(sceneryOptions.accent),
  palette: z.enum(sceneryOptions.palette),
})
export type Scenery = z.infer<typeof scenerySchema>
