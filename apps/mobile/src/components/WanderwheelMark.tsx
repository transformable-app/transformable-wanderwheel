import React, { useEffect } from 'react'
import Svg, { Circle, G, Path } from 'react-native-svg'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import { useMotion } from '@/theme/MotionProvider'

const AnimatedCircle = Animated.createAnimatedComponent(Circle)

type Props = {
  size?: number
  badge?: string
  route?: string
  accent?: string
}

// S-route coordinates matching WanderwheelMark/styles.css:
// M11 28 H25 a4 4 0 0 0 0-8 H15 a4 4 0 0 1 0-8 h14
function pointOnRoute(t: number): { x: number; y: number } {
  'worklet'

  // Ping-pong 0 -> 1 -> 0 over 24s
  const u = t <= 0.5 ? t * 2 : (1 - t) * 2
  // 5 segments: bottom straight (11..25, y=28), right arc (y=28..20), mid straight (25..15, y=20), left arc (y=20..12), top straight (15..29, y=12)
  if (u < 0.25) {
    const s = u / 0.25
    return { x: 11 + s * 14, y: 28 }
  }
  if (u < 0.4) {
    const a = ((u - 0.25) / 0.15) * Math.PI
    return { x: 25 + Math.sin(a) * 4, y: 24 + Math.cos(a) * 4 }
  }
  if (u < 0.6) {
    const s = (u - 0.4) / 0.2
    return { x: 25 - s * 10, y: 20 }
  }
  if (u < 0.75) {
    const a = ((u - 0.6) / 0.15) * Math.PI
    return { x: 15 - Math.sin(a) * 4, y: 16 + Math.cos(a) * 4 }
  }
  const s = (u - 0.75) / 0.25
  return { x: 15 + s * 14, y: 12 }
}

export function WanderwheelMark({
  size = 40,
  badge = '#a83f21',
  route = '#fff7dc',
  accent = '#ffd166',
}: Props) {
  const { reduceMotion, motionReady } = useMotion()
  const progress = useSharedValue(0)

  useEffect(() => {
    if (!motionReady || reduceMotion) return
    progress.value = withRepeat(
      withTiming(1, { duration: 24000, easing: Easing.inOut(Easing.ease) }),
      -1,
      false,
    )
    return () => {
      cancelAnimation(progress)
      progress.value = 0
    }
  }, [motionReady, progress, reduceMotion])

  const animatedProps = useAnimatedProps(() => {
    const pt = pointOnRoute(progress.value)
    return { cx: pt.x, cy: pt.y }
  })

  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" fill="none">
      <Circle cx={20} cy={20} r={19} fill={badge} />
      <G transform="translate(0 -1.5)">
        <Path
          d="M14.6 28H25a4 4 0 0 0 0-8H15a4 4 0 0 1 0-8h10.4"
          stroke={route}
          strokeWidth={3.4}
          strokeLinecap="round"
        />
        <Circle cx={11} cy={28} r={3.6} stroke={route} strokeWidth={3} />
        <AnimatedCircle
          r={3.6}
          fill={accent}
          stroke="#482116"
          strokeWidth={1.5}
          animatedProps={animatedProps}
        />
      </G>
    </Svg>
  )
}
