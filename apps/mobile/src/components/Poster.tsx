import { sceneryLayers } from '@web/components/Journal/sceneryLayers'
import type { Scenery } from '@web/lib/wanderwheel/scenery'
import React, { useEffect } from 'react'
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { useMotion } from '@/theme/MotionProvider'
import { RadBikes } from './RadBikes'

const AnimatedG = Animated.createAnimatedComponent(G)

type PosterProps = {
  scenery?: Scenery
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
    <G
      transform="translate(235 113) scale(1.01)"
      stroke={ink}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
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
            <Circle key={a} cx={x} cy={75} r={1.3} fill={ink} transform={`rotate(${a} ${x} 82)`} />
          ))}
        </G>
      ))}
      {night && <Path d="M214 62l110 19v9l-110-23Z" opacity={0.4} fill="#ffe39e" stroke="none" />}
    </G>
  )
}

export function Poster({
  scenery,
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

  const layers = scenery && sceneryLayers(scenery, variation, night, cloudy, snow)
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

  const { reduceMotion, motionReady } = useMotion()
  const drift = useSharedValue(-24)
  const glow = useSharedValue(0.75)
  const precip = useSharedValue(0)
  const bolt = useSharedValue(0)

  useEffect(() => {
    if (!motionReady || reduceMotion) return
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
    return () => {
      for (const value of [drift, glow, precip, bolt]) cancelAnimation(value)
      drift.value = -24
      glow.value = 0.75
      precip.value = 0
      bolt.value = 0
    }
  }, [bolt, drift, glow, kind, motionReady, precip, rain, reduceMotion, snow])

  const cloudProps = useAnimatedProps(() => ({
    transform: [{ translateX: drift.value }],
  }))

  const glowProps = useAnimatedProps(() => ({
    opacity: glow.value,
  }))

  const precipProps = useAnimatedProps(() => ({
    transform: snow
      ? [
          { translateX: Math.sin(precip.value * Math.PI * 2) * 8 },
          { translateY: precip.value * 40 },
        ]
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

  const gradId = React.useId().replace(/:/g, '') + 'sky'

  return (
    <Svg width={width} height={height} viewBox="0 0 600 240" preserveAspectRatio="xMidYMax slice">
      <Defs>
        <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={layers?.sky ?? sky} />
          <Stop offset="0.72" stopColor={night ? '#836279' : cloudy ? '#ffe1ae' : '#ffedb5'} />
        </LinearGradient>
      </Defs>
      <Path fill={`url(#${gradId})`} d="M0 0H600V240H0Z" />

      {/* Stars */}
      {night &&
        !cloudy &&
        Array.from({ length: 39 }, (_, i) => (
          <Circle
            key={i}
            fill="#fff4c1"
            cx={(i * 137) % 600}
            cy={10 + ((i * 31) % 99)}
            r={i % 3 === 1 ? 1.6 : 0.8}
          />
        ))}

      {/* Sun or Moon + Halo */}
      {!cloudy && kind !== 'neutral' && (
        <AnimatedG animatedProps={glowProps}>
          <Circle
            cx={353 + variation}
            cy={79}
            r={night ? 27 : 48}
            fill={night ? '#fff4ca' : '#f96c39'}
          />
        </AnimatedG>
      )}

      {/* Drifting Clouds */}
      {kind !== 'clear' && (
        <AnimatedG
          animatedProps={cloudProps}
          fill={night ? '#52617a' : rain ? '#486577' : '#fff5df'}
          opacity={cloudy ? 0.72 : 0.85}
        >
          {Array.from({ length: cloudy ? 10 : 3 }, (_, i) => (
            <Path
              key={i}
              transform={`translate(${100 + ((i * 181) % 520)} ${28 + ((i * 19) % 65)}) scale(${cloudy ? 1.3 : 0.94})`}
              d="M-110 0l26-5h31l15-8 12 1 17-10h24l22 14h18l14 6 30 2Z"
            />
          ))}
        </AnimatedG>
      )}

      {/* Lightning */}
      {kind === 'storm' && (
        <AnimatedG animatedProps={boltProps}>
          <Path d="M337 31l-25 40h14l-11 26 36-41h-17l16-25Z" fill="#ffe582" />
        </AnimatedG>
      )}

      {layers ? (
        layers.paths.map((path, i) => <Path key={i} {...path} />)
      ) : (
        <G>
          {/* City Skylines or Rural/Mountain Terrain */}
          {city ? (
            <G>
              {[0, 1].map((row) => (
                <G key={row} fill={row ? mid : far}>
                  {Array.from({ length: 29 }, (_, i) => {
                    const x = i * 23 - 5 + row * 5
                    const h =
                      19 +
                      ((i * 43 + variation + 40 + scene * 17 + row * 29) %
                        (row ? 44 : scene === 2 ? 84 : 61))
                    return (
                      <G key={i}>
                        <Path d={`M${x} 155v-${h}h${15 + (i % 13)}v${h}Z`} />
                        {Array.from({ length: Math.floor(h / 9) }, (_2, j) => (
                          <Path
                            key={j}
                            d={`M${x + 4} ${161 - h + j * 9}h10`}
                            stroke={night ? '#ffd684' : '#fcd7a2'}
                            strokeWidth={2}
                            strokeDasharray="3 3"
                            opacity={(i + j) % 3 === 1 ? 0.7 : 0.27}
                          />
                        ))}
                      </G>
                    )
                  })}
                </G>
              ))}
              {scene === 2 && (
                <G fill={near}>
                  <Path d="M171 155V90h12V55h9V36h27v38h10v29h12v52ZM398 155l9-102h22l11 102ZM471 153V84h10V64h16v20h10v69Z" />
                  <Path
                    d="M198 38V8m14 30V12m198 45V27m16 30V27M489 64V47"
                    stroke={near}
                    strokeWidth={3}
                  />
                  <Path
                    d="M408 57l22 25-27 28 30 26M428 56l-23 26 29 28-33 26M191 41v86m16-86v98m14-52v46"
                    stroke={night ? '#e3b96c' : '#95b4a6'}
                    opacity={0.58}
                    strokeWidth={2}
                    fill="none"
                  />
                </G>
              )}
              {scene === 1 && (
                <Path fill={near} d="M268 152V82h10V59h11V42l8-17 8 17v17h11v23h9v70Z" />
              )}
              {scene === 3 && (
                <Path
                  fill={near}
                  d="M167 153V99h20V82h9q0-26 26-36v-9h5v9q26 10 26 36h9v17h20v54Z"
                />
              )}
              {scene === 9 && <Path d="M184 150V64h26v86m-29-86 16-29 16 29" fill={near} />}
            </G>
          ) : (
            <G>
              <Path
                fill={far}
                transform={`translate(${(scene - 6) * 12 + variation} 0)`}
                d={
                  scene === 4
                    ? 'M-120 127Q40 83 160 130T442 115T720 140V220H-120Z'
                    : scene === 5 || scene === 6
                      ? 'M-100 160L110 116L150 59H227L240 104L312 128L379 80L449 74L478 114L544 88H720V210H-100Z'
                      : 'M-100 155L94 81L149 93L228 26L275 68L300 61L351 107L420 57L490 108L540 74L720 129V220H-100Z'
                }
              />
              {scene >= 7 && (
                <Path
                  transform={`translate(${(scene - 6) * 12 + variation} 0)`}
                  d="M165 80L228 26L275 68L239 51L243 65L224 47L196 76L206 57ZM392 77L420 57L450 79L418 68Z"
                  fill="#fff2d5"
                />
              )}
              <Path fill={mid} d="M0 85L115 72L205 120L319 97L362 131L451 105L600 77V205H0Z" />
              {scene === 4 &&
                [190, 455, 511].map((x, i) => (
                  <G
                    key={x}
                    transform={`translate(${x} ${78 + i * 7})`}
                    stroke={near}
                    strokeWidth={4}
                  >
                    <Path d="M0 0v84M0 0v-43M0 0l38 21M0 0l-38 21" />
                  </G>
                ))}
              {Array.from({ length: 50 }, (_, i) =>
                tree(i * 13, 160, 9 + Math.sin(i * 5 + variation) * 9 + Math.abs(i - 25) * 1.5, i),
              )}
            </G>
          )}

          {/* Water / Meadow / Snow Band */}
          <Path
            fill={water ? (night ? '#344e62' : '#61a6a2') : snow ? '#fff6e0' : '#9baf7d'}
            d="M0 150H600V205H0Z"
          />
          {water &&
            Array.from({ length: 30 }, (_, i) => (
              <Path
                key={i}
                d={`M${(i * 73) % 600} ${154 + ((i * 7) % 33)}h${13 + ((i * 17) % 72)}`}
                stroke="#ffe7b5"
                opacity={0.55}
                strokeWidth={2}
              />
            ))}
          {scene === 2 && (
            <G stroke={night ? '#ae593e' : '#ae482c'} fill="none">
              <Path d="M0 146H600M0 162H600" strokeWidth={6} />
              <Path d={'M0 160' + 'l15 -14 15 14'.repeat(20)} strokeWidth={3} />
              <Path d="M176 164v21m266-21v23M512 164v24" strokeWidth={12} />
            </G>
          )}
          {!city &&
            [99, 139, 503, 552, 594].map((x, i) =>
              tree(x + variation / 2, 201, [120, 163, 95, 162, 205][i], i),
            )}
        </G>
      )}
      {/* Fog Mist */}
      {kind === 'fog' &&
        [94, 121, 147].map((y) => (
          <Rect key={y} y={y} x={-40} width={680} height={21} fill="#e3eeee" opacity={0.5} />
        ))}

      {/* Foreground Road */}
      <Path
        fill={snow ? '#e3edf2' : night ? '#263246' : rain ? '#567276' : '#c6895b'}
        d="M0 188L600 180V240H0Z"
      />
      <Path
        fill={snow ? 'white' : night ? '#606071' : '#f9ce90'}
        d="M0 217L600 207V212L0 228ZM346 237L600 220V223Z"
      />

      {/* Rain / Snow */}
      {(rain || snow) && (
        <AnimatedG animatedProps={precipProps} opacity={0.65}>
          {Array.from({ length: 18 }, (_, i) => {
            const x = 30 + i * 33
            const y = 20 + ((i * 29) % 120)
            return snow ? (
              <Circle key={i} cx={x} cy={y} r={2.4} fill="#ffffff" />
            ) : (
              <Path
                key={i}
                d={`M${x} ${y} l-6 18`}
                stroke="#dbe9f0"
                strokeWidth={1.6}
                strokeLinecap="round"
              />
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
