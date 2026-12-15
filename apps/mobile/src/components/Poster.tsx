import React, { useEffect } from 'react'
import { AccessibilityInfo } from 'react-native'
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg'
import Animated, {
  Easing,
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { RadBikes } from './RadBikes'

const AnimatedG = Animated.createAnimatedComponent(G)

type PosterProps = {
  variation?: number
  scene?: number
  night?: boolean
  kind?: string
  width?: number | string
  height?: number | string
}

function NV200({ night }: { night: boolean }) {
  const ink = '#152e34'
  return (
    <G transform="translate(235 113) scale(1.01)" stroke={ink} strokeLinejoin="round" strokeLinecap="round">
      <Ellipse cx={111} cy={94} rx={135} ry={6} fill={ink} opacity={0.56} stroke="none" />
      <Path
        d="M6 80L8 21Q8 11 17 10Q67 6 126 10Q140 11 147 18L181 48L205 55Q216 59 216 74L215 84L8 85Z"
        strokeWidth={3.6}
        fill="#fff7dc"
      />
      <Path d="M12 19L115 17V50L10 53Z" fill="#eae4d1" stroke="#d6d3c4" strokeWidth={2} />
      <Path d="M9 60L76 59L99 50L114 50L89 65L9 68Z" fill="#d75b2b" stroke="none" />
      <Path d="M9 70L93 67L122 50H130L100 72L9 76Z" fill="#efab49" stroke="none" />
      <Path d="M120 18L133 19Q140 20 145 25L168 48L120 47Z" fill="#29505c" strokeWidth={3} />
      <Path d="M124 21L138 23L124 43ZM141 25L145 29L132 44H128Z" fill="#7cb6b9" stroke="none" />
      <Path d="M151 23L181 48L175 47Z" fill="#152e34" strokeWidth={2} />
      <Path
        d="M11 47H63M68 18L65 76M114 14L113 76M169 53L167 65M114 76L157 76"
        fill="none"
        stroke="#677875"
        strokeWidth={1.6}
      />
      <Path d="M100 53h8m12 0h8M14 79h191" strokeWidth={4} />
      <Path
        fill={ink}
        strokeWidth={3}
        d="M6 73H16L14 83H4ZM202 71H218V82H198ZM160 43Q170 39 172 43V49L162 51Z"
      />
      <Path d="M8 28h7v23H8Z" fill="#c14029" strokeWidth={2} />
      <Path
        d="M189 54L207 58L212 65L198 64Z"
        fill={night ? '#ffdf78' : '#e8bb64'}
        strokeWidth={1.3}
      />
      <Path d="M17 85a21 21 0 0 1 42 0M157 85a21 21 0 0 1 42 0" fill={ink} strokeWidth={2} />
      {[38, 178].map((x) => (
        <G key={x}>
          <Circle cx={x} cy={82} r={17} fill={ink} />
          <Circle cx={x} cy={82} r={10} fill="#ced4c9" strokeWidth={2} />
          <Circle cx={x} cy={82} r={4} fill={ink} />
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <Circle
              key={a}
              cx={x}
              cy={75}
              r={1.3}
              fill={ink}
              transform={`rotate(${a} ${x} 82)`}
            />
          ))}
        </G>
      ))}
      {night && (
        <Path d="M214 62l110 19v9l-110-23Z" opacity={0.4} fill="#ffe39e" stroke="none" />
      )}
    </G>
  )
}

export function Poster({
  variation = 0,
  scene = 2,
  night = false,
  kind = 'neutral',
  width = '100%',
  height = 190,
}: PosterProps) {
  const snow = kind === 'snow'
  const rain = ['rain', 'storm', 'drizzle'].includes(kind)
  const cloudy = ['cloudy', 'fog', 'snow', 'rain', 'storm', 'drizzle'].includes(kind)
  const city = scene <= 3 || scene === 9
  const water = city || scene === 10 || scene === 11

  const sky = night
    ? '#213353'
    : rain
      ? '#637f91'
      : snow
        ? '#bbd2db'
        : cloudy
          ? '#99b7c0'
          : '#ffc376'
  const far = night ? '#3b5268' : cloudy ? '#789194' : '#ce7750'
  const mid = night ? '#273c51' : cloudy ? '#496e74' : '#91604c'
  const near = night ? '#112339' : '#204b48'

  const drift = useSharedValue(-24)
  const glow = useSharedValue(0.75)
  const precip = useSharedValue(0)
  const bolt = useSharedValue(0)

  useEffect(() => {
    let active = true
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (!active || reduce) return
      drift.value = withRepeat(
        withTiming(24, { duration: 16000, easing: Easing.inOut(Easing.ease) }),
        -1,
        true,
      )
      glow.value = withRepeat(
        withTiming(1, { duration: 4000, easing: Easing.inOut(Easing.ease) }),
        -1,
        true,
      )
      if (rain || snow) {
        precip.value = withRepeat(withTiming(1, { duration: 1000, easing: Easing.linear }), -1, false)
      }
      if (kind === 'storm') {
        bolt.value = withRepeat(
          withSequence(
            withTiming(0, { duration: 4500 }),
            withTiming(1, { duration: 120 }),
            withTiming(0, { duration: 2400 }),
          ),
          -1,
          false,
        )
      }
    })
    return () => {
      active = false
    }
  }, [bolt, drift, glow, kind, precip, rain, snow])

  const cloudProps = useAnimatedProps(() => ({
    transform: [{ translateX: drift.value }],
  }))

  const glowProps = useAnimatedProps(() => ({
    opacity: glow.value,
  }))

  const precipProps = useAnimatedProps(() => ({
    transform: snow
      ? [{ translateX: Math.sin(precip.value * Math.PI * 2) * 8 }, { translateY: precip.value * 40 }]
      : [{ translateX: -precip.value * 16 }, { translateY: precip.value * 55 }],
  }))

  const boltProps = useAnimatedProps(() => ({
    opacity: bolt.value,
  }))

  const tree = (x: number, y: number, h: number, i: number) => (
    <Path
      key={i}
      transform={`translate(${x} ${y}) scale(${h / 100})`}
      fill={near}
      d="M-3 0v-12l-22 4 12-18-9 2 13-22-8 2 10-21-5 1L0-100 11-63l-6-2 10 22-7-3 13 22-9-2 12 19-21-5V0Z"
    />
  )

  return (
    <Svg width={width} height={height} viewBox="0 0 600 240" preserveAspectRatio="xMidYMid slice">
      <Rect width={600} height={240} fill={sky} />

      {/* Sun or Moon + Halo */}
      {kind === 'clear' || kind === 'neutral' ? (
        <AnimatedG animatedProps={glowProps}>
          <Circle cx={353 + variation} cy={79} r={54} fill={night ? '#fff4ca' : '#f96c39'} opacity={0.18} />
          <Circle cx={353 + variation} cy={79} r={28} fill={night ? '#fff4ca' : '#ffcf62'} />
        </AnimatedG>
      ) : null}

      {/* Drifting Clouds */}
      <AnimatedG animatedProps={cloudProps} opacity={cloudy ? 0.55 : 0.35}>
        <Path
          d="M80 68 Q110 42 148 56 Q178 36 212 58 Q236 52 248 72 Z"
          fill={night ? '#52617a' : '#fff5df'}
        />
        <Path
          d="M360 54 Q395 28 432 46 Q464 26 496 48 Q524 44 538 64 Z"
          fill={night ? '#52617a' : '#fff5df'}
        />
      </AnimatedG>

      {/* Lightning */}
      {kind === 'storm' && (
        <AnimatedG animatedProps={boltProps}>
          <Path d="M430 40 L412 88 L428 88 L414 134 L444 76 L426 76 Z" fill="#ffe582" />
        </AnimatedG>
      )}

      {/* Far & Mid Terrain */}
      <Path
        d="M0 155 Q110 115 230 148 T460 132 T600 150 V240 H0 Z"
        fill={far}
      />
      <Path
        d="M0 175 Q140 142 290 168 T600 158 V240 H0 Z"
        fill={mid}
      />

      {/* City / Water / Trees */}
      {city && (
        <Path
          d="M65 170 V126 H90 V170 M98 170 V106 H128 V170 M136 170 V134 H162 V170 M440 170 V116 H468 V170 M476 170 V138 H504 V170"
          fill={near}
          opacity={0.78}
        />
      )}
      {water && <Rect x={0} y={182} width={600} height={24} fill={night ? '#1a2f46' : '#6c989e'} opacity={0.55} />}

      {/* Foreground Ground */}
      <Rect x={0} y={200} width={600} height={40} fill={near} />
      {[56, 92, 515, 554].map((x, i) => tree(x, 205, 58 + (i % 2) * 18, i))}

      {/* Rain / Snow */}
      {(rain || snow) && (
        <AnimatedG animatedProps={precipProps} opacity={0.65}>
          {Array.from({ length: 18 }, (_, i) => {
            const x = 30 + i * 33
            const y = 20 + ((i * 29) % 120)
            return snow ? (
              <Circle key={i} cx={x} cy={y} r={2.4} fill="#ffffff" />
            ) : (
              <Path key={i} d={`M${x} ${y} l-6 18`} stroke="#dbe9f0" strokeWidth={1.6} strokeLinecap="round" />
            )
          })}
        </AnimatedG>
      )}

      {/* Rad Bikes (behind van) + NV200 Van + Rad Bikes (foreground) */}
      <RadBikes foreground={false} />
      <NV200 night={night} />
      <RadBikes foreground={true} />
    </Svg>
  )
}
