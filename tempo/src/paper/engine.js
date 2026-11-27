// EL MOTOR DE PAPEL: un diseño es una pila de RECORTES de papel con grosor, uno detrás de otro, detrás de
// la boca de un televisor. Three.js extruye cada forma 2D (una colina, una nube, un sol) unos milímetros, la ilumina con
// una luz de costado que hace que cada hoja tire sombra sobre la de atrás, y la cámara se inclina un poco siguiendo al
// mouse: así se ve la profundidad.
//
// Medidas en «unidades»: la boca del televisor mide 16 × 9 (16:9), centrada en el origen; el frente del marco está en
// z = 0 y el fondo en z = -DEPTH. Las capas van entre los dos y son más anchas que la boca (SPAN).
import * as THREE from 'three'

export const OPEN_W = 16, OPEN_H = 9, DEPTH = 6.4
// Hasta dónde llega el papel a los lados (en x, desde el centro). Con la cámara inclinada al máximo, por la boca se ve
// hasta ~10,7 en el fondo: las capas van hasta 12 para que nunca se vea el corte.
export const SPAN = 12
// Lo que sube una hoja pegada sobre la de abajo: el grosor del papel con su bisel (0,04 + 2 × 0,012) y un pelo.
export const GLUE_STEP = 0.066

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

// El televisor: sólo el marco (un anillo extruido) y, muy atrás, el fondo del diseño.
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
  // el marco no tira sombra: con la luz de frente, la suya caía como una franja negra sobre el cielo y un costado
  frame.castShadow = false
  group.add(frame)
  // la máscara: un plano enorme del color de alrededor con un hueco del tamaño de la boca, al ras del marco. Lo que está
  // fuera de la boca queda tapado: el papel sólo se ve a través del televisor, y nunca su borde. No tira sombra.
  const mask = new THREE.Shape()
  mask.moveTo(-80, -50); mask.lineTo(80, -50); mask.lineTo(80, 50); mask.lineTo(-80, 50); mask.closePath()
  const maskHole = new THREE.Path()
  maskHole.moveTo(-w, -h); maskHole.lineTo(-w, h); maskHole.lineTo(w, h); maskHole.lineTo(w, -h); maskHole.closePath()
  mask.holes.push(maskHole)
  const veil = new THREE.Mesh(new THREE.ShapeGeometry(mask), new THREE.MeshBasicMaterial({ color: design.room || '#1b1c20', toneMapped: false }))
  veil.position.z = 0.01
  group.add(veil)
  // sin caja: detrás del marco, sólo el fondo del diseño, mucho más grande que la boca, para que al inclinar la cámara
  // nunca se vea dónde termina el papel
  const back = new THREE.Mesh(new THREE.PlaneGeometry(SPAN * 2 + 6, SPAN * 1.4), new THREE.MeshStandardMaterial({ color: design.sky, roughness: 0.95, bumpMap: bump, bumpScale: 0.4 }))
  back.position.z = -DEPTH
  back.receiveShadow = true
  group.add(back)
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

  // la luz: casi de frente (un poco arriba a la izquierda), como una lámpara delante del cuadro. Así cada recorte
  // proyecta su SILUETA sobre las capas de atrás: el árbol sobre la colina, la montaña sobre el cielo. Por cada unidad
  // de profundidad entre dos hojas, la sombra se corre ~0,2 a la derecha y ~0,4 hacia abajo.
  const sun = new THREE.DirectionalLight('#fff6e8', 2.9)
  sun.position.set(-4, 7, 18)
  sun.target.position.set(0, 0, -DEPTH / 2)
  sun.castShadow = true
  sun.shadow.mapSize.set(4096, 4096) // siluetas nítidas: ~0,007 unidades por punto
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 10, bottom: -10, near: 1, far: 45 })
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.02
  sun.shadow.radius = 3
  sun.shadow.intensity = 0.62 // una sombra de papel no es negra: oscurece el color de la hoja de atrás
  scene.add(sun, sun.target)
  scene.add(new THREE.HemisphereLight('#e8f0ff', '#8d837a', 0.75)) // poco relleno: que las sombras se lean

  const bump = paperTexture()
  scene.add(tvBox(bump, design))
  // las capas, de atrás hacia adelante. Hay dos clases (Miguel, 2026-11-26: «unos deberían estar pegados y otros
  // distanciados»):
  //   · un PLANO (`id` y `z`): una hoja con aire detrás; tira su silueta larga sobre lo de atrás (el cielo, una
  //     cordillera, una fila de colinas);
  //   · una pieza PEGADA (`glue: '<id del plano>'`): va encima de ese plano, tocándolo, como papel pegado con
  //     pegante; las que se pegan al mismo plano se apilan en orden. Sólo deja la sombrita del canto (la sombra de un
  //     ciprés sobre su colina, la nieve sobre la montaña, la vena sobre la hoja).
  const layers = design.layers, planeZ = {}, stacked = {}
  layers.forEach((layer, i) => {
    let z = layer.z ?? -DEPTH + 0.3 + ((DEPTH - 0.6) * i) / Math.max(1, layers.length - 1)
    if (layer.glue) {
      if (!(layer.glue in planeZ)) throw new Error(`la capa pegada a «${layer.glue}» va antes que su plano`)
      stacked[layer.glue] = (stacked[layer.glue] || 0) + 1
      z = planeZ[layer.glue] + GLUE_STEP * stacked[layer.glue]
    }
    if (layer.id) planeZ[layer.id] = z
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
