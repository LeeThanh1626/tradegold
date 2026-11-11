import * as THREE from "three"
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"

/** Cạnh khung vẽ robot (px). */
export const ROBOT_SIZE = 104

/**
 * Robot 3D dựng bằng khối hình học (không cần tệp mô hình): đầu đen bóng, kính mặt, mắt phát sáng, ăng-ten,
 * thân vàng, hai tay rời và lửa đẩy. Trả về hàm vẽ từng khung hình và hàm dọn dẹp.
 */
export function createRobot(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(ROBOT_SIZE, ROBOT_SIZE, false)
  renderer.toneMapping = THREE.ACESFilmicToneMapping

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04) // phản chiếu cho kim loại trông thật
  scene.environment = env.texture
  const key = new THREE.DirectionalLight(0xffffff, 2.2)
  key.position.set(2, 3, 4)
  scene.add(key)

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50)
  camera.position.set(0, 0, 9.4)

  const gold = new THREE.MeshStandardMaterial({ color: 0xe2a52c, metalness: 1, roughness: 0.25 })
  const shell = new THREE.MeshStandardMaterial({ color: 0x1d1a12, metalness: 0.75, roughness: 0.32 })
  const glass = new THREE.MeshStandardMaterial({ color: 0x040404, metalness: 0.9, roughness: 0.06 })
  const light = new THREE.MeshStandardMaterial({ color: 0xfff1c2, emissive: 0xf7c64a, emissiveIntensity: 2 })
  const flame = new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.7 })

  const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const mesh = new THREE.Mesh(geometry, material)
    parent.add(mesh)
    return mesh
  }

  const robot = new THREE.Group()
  scene.add(robot)

  const head = new THREE.Group()
  head.position.y = 0.62
  robot.add(head)
  add(head, new THREE.SphereGeometry(1, 48, 32), shell).scale.set(1.18, 0.96, 1)
  const visor = add(head, new THREE.SphereGeometry(0.9, 48, 32), glass)
  visor.scale.set(1.08, 0.66, 0.62)
  visor.position.z = 0.5
  const band = add(head, new THREE.TorusGeometry(1.06, 0.06, 16, 64), gold) // viền vàng quanh đầu
  band.rotation.x = Math.PI / 2
  band.scale.set(1.12, 1, 1)
  band.position.y = -0.3
  const eyes = [-0.34, 0.34].map((x) => {
    const eye = add(head, new THREE.CapsuleGeometry(0.13, 0.2, 8, 16), light)
    eye.position.set(x, 0.04, 1.08) // nhô ra khỏi mặt kính để luôn thấy rõ
    return eye
  })
  for (const x of [-1.22, 1.22]) {
    const ear = add(head, new THREE.CylinderGeometry(0.22, 0.22, 0.2, 24), gold)
    ear.rotation.z = Math.PI / 2
    ear.position.x = x
  }
  add(head, new THREE.CylinderGeometry(0.035, 0.035, 0.5, 12), gold).position.y = 1.15
  const tipLight = light.clone()
  add(head, new THREE.SphereGeometry(0.13, 24, 16), tipLight).position.y = 1.46

  const body = add(robot, new THREE.CapsuleGeometry(0.56, 0.3, 8, 32), gold)
  body.position.y = -0.92
  body.scale.z = 0.9
  add(robot, new THREE.SphereGeometry(0.13, 24, 16), light).position.set(0, -0.82, 0.52) // đèn ngực
  const hands = [-1, 1].map((side) => {
    const hand = add(robot, new THREE.SphereGeometry(0.2, 24, 16), shell)
    hand.position.set(side * 0.98, -0.8, 0.15)
    return hand
  })
  const jet = add(robot, new THREE.ConeGeometry(0.3, 0.8, 24, 1, true), flame)
  jet.rotation.x = Math.PI
  jet.position.y = -1.92

  let yaw = 0
  let pitch = 0
  return {
    /** t: giây. vx, vy: vận tốc trên màn hình trong khoảng -1..1. active: bot đang chạy (mắt và ăng-ten sáng hơn).
     *  look: điểm đang rọi đèn so với robot, mỗi chiều -1..1 (x: trái→phải, y: trên→dưới); null = không rọi. */
    render(t: number, vx: number, vy: number, look: { x: number; y: number } | null, active: boolean) {
      robot.position.y = Math.sin(t * 2.2) * 0.13 // lơ lửng
      // Đang rọi đèn thì cả đầu và mắt quay về đúng điểm rọi; không thì quay theo hướng bay, đứng yên thì ngó nghiêng
      // (tối đa ~55 độ để vẫn thấy cả hai mắt khi nhìn hẳn sang một bên)
      const wantYaw = look ? look.x * 0.95 : vx * 1.05 + Math.sin(t * 0.7) * 0.3 * (1 - Math.abs(vx))
      const wantPitch = look ? look.y * 0.55 : vy * 0.22
      yaw += (wantYaw - yaw) * 0.08
      pitch += (wantPitch - pitch) * 0.08
      robot.rotation.set(pitch, yaw, -vx * 0.24)
      head.rotation.z = Math.sin(t * 1.3) * 0.05
      const blink = t % 4.2 > 4.05 ? 0.12 : 1
      for (const eye of eyes) eye.scale.y = blink
      light.emissiveIntensity = active ? 2.8 : 1.3
      tipLight.emissiveIntensity = active ? 2 + Math.sin(t * 6) * 1.6 : 0.5
      hands.forEach((hand, i) => {
        hand.position.y = -0.8 + Math.sin(t * 2.2 + i * Math.PI) * 0.09
      })
      jet.scale.set(1, 0.75 + Math.random() * 0.4 + Math.hypot(vx, vy) * 0.5, 1)
      renderer.render(scene, camera)
    },
    dispose() {
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose()
      })
      for (const m of [gold, shell, glass, light, tipLight, flame]) m.dispose()
      env.dispose()
      pmrem.dispose()
      renderer.dispose()
    },
  }
}
