'use client'

import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

const PARTICLE_COUNT = 11000
// Spherical shell — keeps particles far from the action zone (-25 < z < 15)
const SHELL_INNER = 30
const SHELL_OUTER = 110

const PALETTE: readonly THREE.Color[] = [
  new THREE.Color('#ffffff'),
  new THREE.Color('#ffffff'),
  new THREE.Color('#ffffff'),
  new THREE.Color('#e8efff'),
  new THREE.Color('#d8e4ff'),
] as const

function seededRandom(seed: number): () => number {
  let state = seed || 1
  return () => {
    state = Math.imul(state, 1664525) + 1013904223
    return (state >>> 0) / 4294967296
  }
}

function createSoftPointTexture(): THREE.Texture {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return new THREE.Texture()
  const cx = size / 2
  const cy = size / 2
  const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, cx)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.25, 'rgba(255,255,255,0.6)')
  gradient.addColorStop(0.55, 'rgba(255,255,255,0.18)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)
  const texture = new THREE.CanvasTexture(canvas)
  texture.needsUpdate = true
  return texture
}

export function Galaxy() {
  const pointsRef = useRef<THREE.Points>(null)

  const resources = useMemo(() => {
    const rand = seededRandom(20260605)
    const positions = new Float32Array(PARTICLE_COUNT * 3)
    const homePositions = new Float32Array(PARTICLE_COUNT * 3)
    const colors = new Float32Array(PARTICLE_COUNT * 3)
    const baseColors = new Float32Array(PARTICLE_COUNT * 3)
    const phases = new Float32Array(PARTICLE_COUNT)
    const seedsX = new Float32Array(PARTICLE_COUNT)
    const seedsZ = new Float32Array(PARTICLE_COUNT)

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3

      // Uniform distribution on a spherical shell — full 360° wraparound, no flat plane
      const u = rand()
      const v = rand()
      const theta = u * 2 * Math.PI
      const phi = Math.acos(2 * v - 1)
      // Cube-root keeps shell biased toward inner radius for slight density gradient
      const r = SHELL_INNER + Math.cbrt(rand()) * (SHELL_OUTER - SHELL_INNER)

      const x = r * Math.sin(phi) * Math.cos(theta)
      const y = r * Math.sin(phi) * Math.sin(theta)
      const z = r * Math.cos(phi)

      positions[i3] = x
      positions[i3 + 1] = y
      positions[i3 + 2] = z
      homePositions[i3] = x
      homePositions[i3 + 1] = y
      homePositions[i3 + 2] = z

      const chosen = PALETTE[Math.floor(rand() * PALETTE.length)]
      // Brighter floor (0.3) + smaller power (4) so more stars in mid-bright range
      const sizeFactor = 0.3 + Math.pow(rand(), 4) * 1.4
      const cr = chosen.r * sizeFactor
      const cg = chosen.g * sizeFactor
      const cb = chosen.b * sizeFactor

      baseColors[i3] = cr
      baseColors[i3 + 1] = cg
      baseColors[i3 + 2] = cb
      colors[i3] = cr
      colors[i3 + 1] = cg
      colors[i3 + 2] = cb

      phases[i] = rand() * Math.PI * 2
      seedsX[i] = rand() * 1000
      seedsZ[i] = rand() * 1000
    }

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))

    const texture = createSoftPointTexture()

    const material = new THREE.PointsMaterial({
      // Larger size for brighter, more visible starfield
      size: 0.75,
      sizeAttenuation: true,
      map: texture,
      alphaMap: texture,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      // Fog interaction must be enabled for distant particles to fade into deep black
      fog: true,
    })

    return { geometry, material, texture, homePositions, phases, seedsX, seedsZ, baseColors }
  }, [])

  useEffect(() => {
    return () => {
      resources.geometry.dispose()
      resources.material.dispose()
      resources.texture.dispose()
    }
  }, [resources])

  useFrame(({ clock }) => {
    if (!pointsRef.current) return
    const time = clock.getElapsedTime()
    const posAttr = resources.geometry.getAttribute('position') as THREE.BufferAttribute
    const colAttr = resources.geometry.getAttribute('color') as THREE.BufferAttribute
    const positions = posAttr.array as Float32Array
    const colors = colAttr.array as Float32Array
    const { homePositions, phases, seedsX, seedsZ, baseColors } = resources

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3
      // Subtle drift — 0.04 unit envelope
      const dx = Math.sin(time * 0.5 + seedsX[i]) * 0.04
      const dz = Math.cos(time * 0.45 + seedsZ[i]) * 0.04
      positions[i3] = homePositions[i3] + dx
      positions[i3 + 2] = homePositions[i3 + 2] + dz
      // Twinkle: 0.7 ~ 1.0 (less aggressive dimming than before)
      const twinkle = 0.7 + 0.3 * (0.5 + 0.5 * Math.sin(time * 0.5 + phases[i]))
      colors[i3] = baseColors[i3] * twinkle
      colors[i3 + 1] = baseColors[i3 + 1] * twinkle
      colors[i3 + 2] = baseColors[i3 + 2] * twinkle
    }

    posAttr.needsUpdate = true
    colAttr.needsUpdate = true
  })

  return <points ref={pointsRef} geometry={resources.geometry} material={resources.material} />
}
