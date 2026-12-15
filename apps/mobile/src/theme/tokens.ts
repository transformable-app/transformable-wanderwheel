import { Platform } from 'react-native'

export type ThemeMode = 'light' | 'dark'

export const palette = {
  light: {
    paper: '#fcf8ee',
    surface: '#fffdf7',
    field: '#ffffff',
    hover: '#f5ebd9',
    hero: '#ffdfab',
    rust: '#a83f21',
    selected: '#a83f21',
    sun: '#ef8039',
    rule: '#dfd6c4',
    dim: '#716755',
    ink: '#2c352b',
    done: '#238352',
    atlasBg: '#dce9de',
    stopBg: '#fae2d6',
    stopFg: '#a63e1e',
    trailBg: '#d9ebd5',
    trailFg: '#286144',
    eventBg: '#ede1f3',
    eventFg: '#77358f',
    pinTrail: '#167357',
    pinEvent: '#8751ae',
    pinHere: '#a63d1e',
  },
  dark: {
    paper: '#132322',
    surface: '#203433',
    field: '#192d2c',
    hover: '#29403e',
    hero: '#263c3c',
    rust: '#ffae79',
    selected: '#a83f21',
    sun: '#ef8039',
    rule: '#435957',
    dim: '#b8c8bf',
    ink: '#f4efe2',
    done: '#8bd7a7',
    atlasBg: '#273c39',
    stopBg: '#3c251d',
    stopFg: '#ffae79',
    trailBg: '#1d3629',
    trailFg: '#8bd7a7',
    eventBg: '#32233b',
    eventFg: '#d6a8ef',
    pinTrail: '#167357',
    pinEvent: '#8751ae',
    pinHere: '#a63d1e',
  },
} as const

export type ThemeColors = (typeof palette)['light'] | (typeof palette)['dark']

export const fonts = {
  display: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
  body: Platform.select({ ios: 'System', android: 'sans-serif', default: 'sans-serif' }),
} as const
