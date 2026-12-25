import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export class OrbitScene {
  constructor(container) {
    this.container = container;
    this.items = [];
    this.clock = 0;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x071020, 0.018);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    this.camera.position.set(0, 5.2, 10.5);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.minDistance = 5.5;
    this.controls.maxDistance = 19;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.35;
    this.buildEnvironment();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.animate();
  }

  buildEnvironment() {
    this.scene.add(new THREE.AmbientLight(0x9db8d8, 1.15));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(5, 4, 7);
    this.scene.add(sun);
    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(2.15, 64, 64),
      new THREE.MeshStandardMaterial({ map: this.makeEarthTexture(), roughness: 0.9, metalness: 0.02 })
    );
    this.earth = earth;
    this.scene.add(earth);
    const atmosphere = new THREE.Mesh(new THREE.SphereGeometry(2.22, 64, 64), new THREE.MeshBasicMaterial({ color: 0x318bd7, transparent: true, opacity: 0.12, side: THREE.BackSide }));
    this.scene.add(atmosphere);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(2.34, 64, 64), new THREE.MeshBasicMaterial({ color: 0x2466bb, transparent: true, opacity: 0.055, side: THREE.BackSide }));
    this.scene.add(glow);
    const starGeometry = new THREE.BufferGeometry();
    const starPositions = [];
    for (let i = 0; i < 1100; i += 1) {
      const radius = 13 + Math.random() * 22;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPositions.push(radius * Math.sin(phi) * Math.cos(theta), radius * Math.cos(phi), radius * Math.sin(phi) * Math.sin(theta));
    }
    starGeometry.setAttribute("position", new THREE.Float32BufferAttribute(starPositions, 3));
    this.scene.add(new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: 0x9db8dc, size: 0.035, transparent: true, opacity: 0.7 })));
    this.orbitGroup = new THREE.Group();
    this.scene.add(this.orbitGroup);
  }

  makeEarthTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 1024; canvas.height = 512;
    const ctx = canvas.getContext("2d");
    const gradient = ctx.createLinearGradient(0, 0, 0, 512);
    gradient.addColorStop(0, "#174b75"); gradient.addColorStop(0.5, "#17628b"); gradient.addColorStop(1, "#0b315d");
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 1024, 512);
    // Стилизованные континенты для учебной визуализации, не географическая карта.
    ctx.fillStyle = "#397d69";
    const land = [
      [160,150,95,50],[245,230,60,95],[410,130,80,42],[490,220,48,70],
      [650,145,115,58],[720,245,80,75],[850,115,55,34],[900,300,65,48],
      [90,350,55,32],[560,370,75,30]
    ];
    land.forEach(([x,y,rx,ry]) => { ctx.beginPath(); ctx.ellipse(x,y,rx,ry,Math.random()*.7,0,Math.PI*2); ctx.fill(); });
    ctx.globalAlpha = 0.13; ctx.strokeStyle = "#a9d8e8"; ctx.lineWidth = 2;
    for (let y = 40; y < 512; y += 42) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(1024,y); ctx.stroke(); }
    for (let x = 30; x < 1024; x += 64) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,512); ctx.stroke(); }
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return texture;
  }

  setObjects(satellites, debris) {
    this.items.forEach(item => { this.orbitGroup.remove(item.mesh); item.mesh.geometry.dispose(); item.mesh.material.dispose(); });
    this.items = [];
    const total = satellites + debris;
    for (let i = 0; i < total; i += 1) {
      const isSatellite = i < satellites;
      const radius = 2.85 + Math.random() * (isSatellite ? 1.15 : 1.8);
      const angle = Math.random() * Math.PI * 2;
      const inclination = (Math.random() - 0.5) * 1.2;
      const size = isSatellite ? 0.055 : 0.018 + Math.random() * 0.018;
      const material = new THREE.MeshStandardMaterial({ color: isSatellite ? 0x62e2df : 0xffb36b, emissive: isSatellite ? 0x124d4d : 0x63320e, emissiveIntensity: 0.7, roughness: 0.45 });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(size, 10, 10), material);
      this.orbitGroup.add(mesh);
      this.items.push({ mesh, radius, angle, inclination, speed: (isSatellite ? 0.17 : 0.13) + Math.random() * 0.12, isSatellite });
    }
    this.updatePositions();
  }

  updateCounts(satellites, debris) {
    const currentSat = this.items.filter(x => x.isSatellite).length;
    const currentDebris = this.items.length - currentSat;
    if (currentSat !== satellites || currentDebris !== debris) this.setObjects(satellites, debris);
  }

  updatePositions() {
    this.items.forEach(item => {
      const a = item.angle;
      item.mesh.position.set(Math.cos(a) * item.radius, Math.sin(a * 0.7) * item.inclination, Math.sin(a) * item.radius);
    });
  }

  advance(delta = 0.016) {
    this.clock += delta;
    this.earth.rotation.y += delta * 0.035;
    this.items.forEach(item => { item.angle += item.speed * delta; });
    this.updatePositions();
  }

  animate = () => {
    this.animationId = requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  resize() {
    const width = this.container.clientWidth || 1;
    const height = this.container.clientHeight || 1;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  destroy() {
    cancelAnimationFrame(this.animationId);
    this.resizeObserver?.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
  }
}