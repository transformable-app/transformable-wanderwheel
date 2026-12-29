import React, { useEffect } from 'react'
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg'
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  SharedValue,
  useAnimatedProps,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { useMotion } from '@/theme/MotionProvider'

const AnimatedG = Animated.createAnimatedComponent(G<{ matrix?: number[] }>)

// Reanimated updates the native SVG group directly, bypassing G's JSX transform parser.
function matrix(x: number, y: number, degrees = 0, scale = 1, offsetX = 0, offsetY = 0) {
  'worklet'
  const radians = degrees * Math.PI / 180
  const c = Math.cos(radians) * scale
  const s = Math.sin(radians) * scale
  return [c, s, -s, c, x + c * offsetX - s * offsetY, y + s * offsetX + c * offsetY]
}
const ink = '#13272c'

function Bike({ runner, spokesDeg }: { runner: boolean; spokesDeg: SharedValue<number> }) {
  const paint = runner ? '#61965a' : '#fffefa'
  const radius = runner ? 12 : 14
  const frame = runner
    ? 'M-23 0L-9 -20L-5 1H5L17 -21M-23 0L-5 1M-23 -21H-9M-23 -21V0'
    : 'M-23 0L-8 -21L-3 0ZM-8 -21L16 -23L-3 0'

  const spokesProps = useAnimatedProps(() => ({
    matrix: matrix(0, 0, spokesDeg.value),
  }))

  return (
    <G
      transform={`translate(0 ${-radius})`}
      fill="none"
      stroke={ink}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {[-23, 23].map((x) => (
        <G key={x} transform={`translate(${x} 0)`}>
          <Circle r={radius - 1.8} strokeWidth={runner ? 5 : 3.5} />
          <Circle r={radius - 4} stroke="#ded9bf" />
          <AnimatedG animatedProps={spokesProps}>
            <Path d="M-8 0H8M0 -8V8M-6 -6L6 6M-6 6L6 -6" stroke="#a4ada5" />
          </AnimatedG>
          <Circle r={x < 0 ? 3 : 1.7} fill={ink} />
        </G>
      ))}
      <Path d="M23 0L14 -29H9M-5 0L-10 -27" strokeWidth={3} />
      <Path d={frame} strokeWidth={5} />
      <Path d={frame} stroke={paint} strokeWidth={2.8} />
      <Path d={runner ? 'M-4 -18L-2 -6' : 'M1 -9L10 -19'} strokeWidth={5} />
      <Path d="M-16 -27H-6M9 -30H15" strokeWidth={4} />
      {runner ? (
        <Path d="M-32 -21H-15" strokeWidth={5} />
      ) : (
        <G stroke="#101113">
          <Path d="M-30 -20L-23 0L-16 -20" strokeWidth={1.6} />
          <Path d="M-32 -20H-9" strokeWidth={3.5} />
        </G>
      )}
      <Path d="M-31 -20h2" stroke="#ef6338" strokeWidth={2} />
      <Circle cx={18} cy={-23} r={2.5} fill="#ffcf62" />
      <Circle cx={-4} r={4} fill={ink} />
      <Path d="M-4 0L0 5H4" strokeWidth={2} />
    </G>
  )
}

function AnimatedBike({ runner, foreground }: { runner: boolean; foreground: boolean }) {
  const { reduceMotion, motionReady } = useMotion()
  const parkX = runner ? 320 : 285
  const parkY = runner ? 230 : 215
  const reverseDeg = runner ? -716 : -614
  const parkDeg = runner ? 163 : -4
  const delay = runner ? 3300 : 1000

  const exitProgress = useSharedValue(0)
  const parkProgress = useSharedValue(0)
  const exitVisible = useSharedValue(0)
  const parkVisible = useSharedValue(0)
  const spokesDeg = useSharedValue(0)

  useEffect(() => {
    if (!motionReady) return
    const reset = () => {
      for (const value of [exitProgress, parkProgress, exitVisible, parkVisible, spokesDeg]) {
        cancelAnimation(value)
        value.value = 0
      }
    }
    if (reduceMotion) {
      if (foreground) {
        parkProgress.value = 1
        parkVisible.value = 1
        spokesDeg.value = parkDeg
      }
      return reset
    }

    if (!foreground) {
      exitVisible.value = withDelay(
        delay,
        withSequence(
          withTiming(1, { duration: 1 }),
          withDelay(2598, withTiming(0, { duration: 1 })),
        ),
      )
      exitProgress.value = withDelay(
        delay,
        withTiming(1, { duration: 2600, easing: Easing.linear }),
      )
    } else {
      parkVisible.value = withDelay(delay + 2600, withTiming(1, { duration: 1 }))
      parkProgress.value = withDelay(
        delay + 2600,
        withSequence(
          withTiming(0.1, { duration: 300, easing: Easing.out(Easing.ease) }),
          withTiming(0.21, { duration: 330, easing: Easing.in(Easing.ease) }),
          withTiming(1, { duration: 2370, easing: Easing.out(Easing.ease) }),
        ),
      )
    }

    spokesDeg.value = withDelay(
      delay,
      withSequence(
        withTiming(0, { duration: 702, easing: Easing.linear }),
        withTiming(reverseDeg * 0.936, { duration: 1898, easing: Easing.linear }),
        withTiming(reverseDeg, { duration: 300, easing: Easing.out(Easing.ease) }),
        withTiming(reverseDeg * 0.91, { duration: 330, easing: Easing.in(Easing.ease) }),
        withTiming(parkDeg, { duration: 2370, easing: Easing.out(Easing.ease) }),
      ),
    )
    return reset
  }, [
    delay,
    exitProgress,
    exitVisible,
    foreground,
    motionReady,
    parkDeg,
    parkProgress,
    parkVisible,
    reduceMotion,
    reverseDeg,
    spokesDeg,
  ])

  const exitProps = useAnimatedProps(() => {
    const p = exitProgress.value
    const x = interpolate(p, [0, 0.27, 0.64, 0.69, 0.77, 0.83, 0.94, 1], [259, 259, 190, 181, 166, 154, 133, 122])
    const y = interpolate(p, [0, 0.27, 0.64, 0.69, 0.77, 0.83, 0.94, 1], [187, 187, 204, 206, 215, 219, 221, 222])
    const rot = interpolate(p, [0, 0.27, 0.64, 0.69, 0.77, 0.83, 0.94, 1], [-14, -14, -14, -19, -27, -24, -3, 0])
    return {
      opacity: exitVisible.value,
      matrix: exitVisible.value ? matrix(x, y, rot, 1, 23) : matrix(-500, 0),
    }
  })

  const parkProps = useAnimatedProps(() => {
    const p = parkProgress.value
    const x = interpolate(p, [0, 0.1, 0.21, 1], [145, 136, 149, parkX])
    const y = interpolate(p, [0, 0.1, 0.21, 1], [222, 225, 225, parkY])
    return {
      opacity: parkVisible.value,
      // Keep the parked copy outside the viewBox until the ramp handoff.
      matrix: parkVisible.value ? matrix(x, y) : matrix(-500, 0),
    }
  })

  return (
    <AnimatedG animatedProps={foreground ? parkProps : exitProps}>
      {foreground && <Ellipse rx={39} ry={3} fill={ink} opacity={0.32} />}
      <Bike runner={runner} spokesDeg={spokesDeg} />
    </AnimatedG>
  )
}

function Ramp() {
  const { reduceMotion, motionReady } = useMotion()
  const rampOpen = useSharedValue(0)

  useEffect(() => {
    if (!motionReady || reduceMotion) return
    rampOpen.value = withSequence(
      withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.ease) }),
      withDelay(7800, withTiming(0, { duration: 1600, easing: Easing.inOut(Easing.ease) })),
    )
    return () => {
      cancelAnimation(rampOpen)
      rampOpen.value = 0
    }
  }, [motionReady, rampOpen, reduceMotion])

  const rampProps = useAnimatedProps(() => {
    const tx = interpolate(rampOpen.value, [0, 1], [6, 0])
    const deg = interpolate(rampOpen.value, [0, 1], [109, 0])
    return {
      matrix: matrix(242 + tx, 193, deg, 0.68, -242, -193),
    }
  })

  return (
    <AnimatedG animatedProps={rampProps}>
      <Path d="M244 190L151 213L159 218L244 197Z" fill="#101113" />
      <Path d="M155 214L241 193" stroke="#565759" strokeWidth={1.6} />
    </AnimatedG>
  )
}

// Switch layers at the foot of the ramp so the van hides the bikes until they exit.
export function RadBikes({ foreground }: { foreground: boolean }) {
  return (
    <>
      {!foreground && <Ramp />}
      <AnimatedBike runner={false} foreground={foreground} />
      <AnimatedBike runner={true} foreground={foreground} />
    </>
  )
}
