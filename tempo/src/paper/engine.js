// EL MOTOR DE PAPEL: un diseño es una pila de RECORTES de papel con grosor, uno detrás de otro, dentro de una caja con
// la boca de un televisor. Three.js extruye cada forma 2D (una colina, una nube, un sol) unos milímetros, la ilumina con
// una luz de costado que hace que cada hoja tire sombra sobre la de atrás, y la cámara se inclina un poco siguiendo al
// mouse: así se ve la profundidad.
//
// Medidas en «unidades»: la boca del televisor mide 16 × 9 (16:9), centrada en el origen; el frente del marco está en
// z = 0 y el fondo de la caja en z = -DEPTH. Las capas de un diseño van entre las dos.
import * as THREE from 'three'

export const OPEN_W = 16, OPEN_H = 9, DEPTH = 6.4

// La textura del papel: grano fino, como relieve (bumpMap). Se hace una vez, en un canvas.
function paperTexture() {
  const size = 256, c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d'), img = g.createImageData(size, size)
  for (let i = 0; i < size * size; i++) {
    const fiber = Math.sin((i % size) * 0.35 + Math.floor(i / size) * 0.05) * 6
    const v = 128 + (Math.random() - 0.5) * 70 + fiber
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v
    img.data[i * 4 + 3] = 255
  }
  g.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(0.35, 0.35) // las UV del frente son las coordenadas de la forma: una repetición cada ~3 unidades
  return tex
}

// Un recorte: las formas de una capa, extruidas con el grosor del papel y un borde apenas redondeado.
function cutout(shapes, { color, thickness = 0.04, z = 0, bump }) {
  const geo = new THREE.ExtrudeGeometry(shapes, {
    depth: thickness, curveSegments: 28, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1,
  })
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, bumpMap: bump, bumpScale: 0.6 })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.z = z
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

// El televisor: sólo el marco (un anillo extruido) y, detrás, la caja con sus cuatro paredes y el fondo.
function tvBox(bump, design) {
  const group = new THREE.Group()
  const border = 0.55, w = OPEN_W / 2, h = OPEN_H / 2
  const ring = new THREE.Shape()
  ring.moveTo(-w - border, -h - border); ring.lineTo(w + border, -h - border); ring.lineTo(w + border, h + border); ring.lineTo(-w - border, h + border); ring.closePath()
  const hole = new THREE.Path()
  hole.moveTo(-w, -h); hole.lineTo(-w, h); hole.lineTo(w, h); hole.lineTo(w, -h); hole.closePath()
  ring.holes.push(hole)
  const frame = new THREE.Mesh(
    new THREE.ExtrudeGeometry(ring, { depth: 0.45, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 3 }),
    new THREE.MeshStandardMaterial({ color: '#16171b', roughness: 0.45, metalness: 0.2 }),
  )
  frame.castShadow = true
  group.add(frame)
  // la caja: paredes del color de la pared del diseño, un poco más oscuras que el fondo
  const wallMat = new THREE.MeshStandardMaterial({ color: design.walls || design.sky, roughness: 0.95, bumpMap: bump, bumpScale: 0.4 })
  const back = new THREE.Mesh(new THREE.PlaneGeometry(OPEN_W + 0.4, OPEN_H + 0.4), new THREE.MeshStandardMaterial({ color: design.sky, roughness: 0.95, bumpMap: bump, bumpScale: 0.4 }))
  back.position.z = -DEPTH
  back.receiveShadow = true
  group.add(back)
  const sides = [
    [OPEN_H, Math.PI / 2, -w, 0, 'y'], [OPEN_H, -Math.PI / 2, w, 0, 'y'],
    [OPEN_W, -Math.PI / 2, 0, h, 'x'], [OPEN_W, Math.PI / 2, 0, -h, 'x'],
  ]
  for (const [len, rot, x, y, axis] of sides) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(axis === 'y' ? DEPTH : len, axis === 'y' ? len : DEPTH), wallMat)
    wall.position.set(x, y, -DEPTH / 2)
    if (axis === 'y') wall.rotation.y = rot
    else wall.rotation.x = rot
    wall.receiveShadow = true
    group.add(wall)
  }
  return group
}

// Arma la escena de un diseño en un canvas. Devuelve con qué moverla y cómo soltarla.
export function mountPaper(canvas, design) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(design.room || '#1b1c20')
  const camera = new THREE.PerspectiveCamera(24, 16 / 9, 1, 80)
  const home = new THREE.Vector3(0, 0, 27)
  camera.position.copy(home)
  const look = new THREE.Vector3(0, 0, -DEPTH / 2)

  // la luz: el sol de costado (arriba a la izquierda) que hace las sombras, y un relleno suave del cielo
  const sun = new THREE.DirectionalLight('#fff4e2', 2.6)
  sun.position.set(-10, 8, 7) // más de costado: sombras más largas de una hoja sobre la otra
  sun.target.position.set(0, 0, -DEPTH / 2)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 8, bottom: -8, near: 1, far: 40 })
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.02
  sun.shadow.radius = 4
  scene.add(sun, sun.target)
  scene.add(new THREE.HemisphereLight('#e4eeff', '#9a8f84', 1.25)) // el relleno de abajo aclara los cantos que miran hacia abajo

  const bump = paperTexture()
  scene.add(tvBox(bump, design))
  // las capas: de atrás hacia adelante, repartidas en la profundidad de la caja
  const layers = design.layers
  layers.forEach((layer, i) => {
    const z = layer.z ?? -DEPTH + 0.3 + ((DEPTH - 0.6) * i) / Math.max(1, layers.length - 1)
    scene.add(cutout(layer.shapes(THREE), { color: layer.color, thickness: layer.thickness, z, bump }))
  })

  // el tamaño: el canvas manda; la cámara se aleja si la ventana es angosta, para que entre el marco entero
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    const fitH = (OPEN_H + 2) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))
    const fitW = (OPEN_W + 2) / camera.aspect / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))
    home.z = Math.max(fitH, fitW)
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(canvas)
  resize()

  // el paralaje: el mouse sobre la escena inclina la cámara (±); al salir, vuelve al centro
  const target = new THREE.Vector2(0, 0), cur = new THREE.Vector2(0, 0)
  function onMove(e) {
    const r = canvas.getBoundingClientRect()
    target.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1))
  }
  function onLeave() { target.set(0, 0) }
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerleave', onLeave)

  let raf = 0
  function frame() {
    raf = requestAnimationFrame(frame)
    cur.lerp(target, 0.06)
    camera.position.set(home.x + cur.x * 3.2, home.y + cur.y * 1.9, home.z)
    camera.lookAt(look)
    renderer.render(scene, camera)
  }
  frame()

  return {
    layers: layers.length,
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerleave', onLeave)
      scene.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()) })
      bump.dispose()
      renderer.dispose()
    },
  }
}
