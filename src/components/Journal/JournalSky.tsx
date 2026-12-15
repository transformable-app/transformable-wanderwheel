'use client'

import { useEffect, useRef } from 'react'

type SkyProps = { kind: string; night: boolean; variation: number }

// Keep the poster's 600 × 240 coordinates so the landscape clips the sky naturally.
export function JournalSky({ kind, night, variation }: SkyProps) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || kind === 'neutral') return
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let disposed = false
    let cleanup: (() => void) | undefined

    async function start() {
      const THREE = await import('three')
      if (disposed || motion.matches || !canvas) return
      const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
      if (!context) return
      const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true })
      renderer.setSize(1200, 480, false)
      const scene = new THREE.Scene()
      const camera = new THREE.OrthographicCamera(0, 600, 240, 0, 0.1, 10)
      camera.position.z = 5
      const circle = new THREE.CircleGeometry(1, 80)
      const shape = new THREE.Shape()
      shape.moveTo(-110, 0)
      for (const [x, y] of [
        [-84, 5],
        [-53, 5],
        [-38, 13],
        [-26, 12],
        [-9, 22],
        [15, 22],
        [37, 8],
        [55, 8],
        [69, 2],
        [99, 0],
      ])
        shape.lineTo(x, y)
      const cloud = new THREE.ShapeGeometry(shape)
      const add = (geometry: typeof circle | typeof cloud, color: string, opacity: number) => {
        const mesh = new THREE.Mesh(
          geometry,
          new THREE.MeshBasicMaterial({
            color,
            opacity,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        )
        mesh.renderOrder = scene.children.length
        scene.add(mesh)
        return mesh
      }
      const clear = kind === 'clear'
      const wet = ['rain', 'drizzle', 'storm'].includes(kind)
      const tint = night ? '#52617a' : wet ? '#486577' : '#fff5df'
      const halos = Array.from({ length: clear ? 3 : 0 }, () => {
        const ring = add(circle, night ? '#fff4ca' : '#f96c39', 0.085)
        ring.position.set(353 + variation, 161, 0)
        return ring
      })
      const banks = Array.from({ length: clear ? 3 : 12 }, (_, i) => {
        const mesh = add(cloud, tint, clear ? (night ? 0.24 : 0.42) : 0.38 + (i % 3) * 0.15)
        const scale = clear ? 0.72 : 0.82 + (i % 3) * 0.29
        mesh.scale.set(scale, clear ? 0.35 : scale, 1)
        return mesh
      })
      const flash = kind === 'storm' ? add(circle, '#ffe582', 0) : null
      flash?.position.set(330, 180, 0)
      flash?.scale.setScalar(100)
      let frame = 0
      let last = -Infinity
      let visible = false
      const layer = canvas.closest('foreignObject')!
      function draw(now: number) {
        frame = requestAnimationFrame(draw)
        if (now - last < 1000 / 30) return
        last = now
        const t = now / 1000
        halos.forEach((ring, i) =>
          ring.scale.setScalar((night ? 27 : 48) + 9 + i * 11 + 4 * Math.sin(t * 0.8 - i)),
        )
        banks.forEach((mesh, i) => {
          const speed = (kind === 'storm' ? 14 : wet ? 9 : 4) * (1 + (i % 3) * 0.6)
          mesh.position.x = ((i * 359 + 260 + t * speed) % 940) - 170
          mesh.position.y =
            240 - (clear ? 36 + i * 30 : 26 + ((i * 37) % 96)) + 3 * Math.sin(t * 0.32 + i)
        })
        if (flash) flash.material.opacity = 0.28 * Math.max(0, 1 - Math.abs((t % 7) - 4.9) * 3)
        renderer.render(scene, camera)
        if (!layer.hasAttribute('data-ready')) layer.setAttribute('data-ready', '')
      }
      function sync() {
        cancelAnimationFrame(frame)
        if (visible && !document.hidden && !motion.matches && !context?.isContextLost()) {
          frame = requestAnimationFrame(draw)
        } else layer.removeAttribute('data-ready')
      }
      const observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting
        sync()
      })
      observer.observe(canvas)
      document.addEventListener('visibilitychange', sync)
      canvas.addEventListener('webglcontextlost', sync)
      canvas.addEventListener('webglcontextrestored', sync)
      cleanup = () => {
        observer.disconnect()
        document.removeEventListener('visibilitychange', sync)
        canvas.removeEventListener('webglcontextlost', sync)
        canvas.removeEventListener('webglcontextrestored', sync)
        cancelAnimationFrame(frame)
        layer.removeAttribute('data-ready')
        for (const mesh of [...banks, ...halos, flash]) mesh?.material.dispose()
        circle.dispose()
        cloud.dispose()
        renderer.dispose()
      }
    }
    function update() {
      cleanup?.()
      cleanup = undefined
      if (!motion.matches)
        void start().catch(() => {
          /* Retain the SVG when WebGL is unavailable. */
        })
    }
    update()
    motion.addEventListener('change', update)
    return () => {
      disposed = true
      motion.removeEventListener('change', update)
      cleanup?.()
    }
  }, [kind, night, variation])

  return (
    <foreignObject className="journalSky" width="600" height="240" aria-hidden="true">
      <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} />
    </foreignObject>
  )
}
