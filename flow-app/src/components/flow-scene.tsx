"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

export type AudioSnapshot = {
  volume: number;
  bass: number;
  treble: number;
  state: "静息" | "响应" | "增强" | "消散";
};

export type WeatherSnapshot = {
  temperature: number;
  windSpeed: number;
  weatherCode: number;
  isDay: boolean;
  label: string;
  source: "live" | "fallback" | "unavailable";
};

export type OrganismForm = "seed" | "bloom" | "flock" | "mist";

export type DragVector = {
  x: number;
  y: number;
};

type FlowSceneProps = {
  audio: AudioSnapshot;
  weather: WeatherSnapshot;
  hour: number;
  active: boolean;
  form: OrganismForm;
  holding: boolean;
  drag: DragVector;
};

type ParticleSeeds = {
  radius: Float32Array;
  theta: Float32Array;
  phi: Float32Array;
  speed: Float32Array;
  phase: Float32Array;
};

type FormPreset = {
  coreScale: number;
  shellScale: number;
  spread: number;
  speed: number;
  noise: number;
  ringOpacity: number;
};

type MotionState = FormPreset & {
  pull: number;
  dragX: number;
  dragY: number;
};

const FORM_PRESETS: Record<OrganismForm, FormPreset> = {
  seed: {
    coreScale: 0.9,
    shellScale: 0.94,
    spread: 0.84,
    speed: 0.8,
    noise: 0.08,
    ringOpacity: 0.07,
  },
  bloom: {
    coreScale: 1.02,
    shellScale: 1.08,
    spread: 1,
    speed: 1,
    noise: 0.14,
    ringOpacity: 0.15,
  },
  flock: {
    coreScale: 0.96,
    shellScale: 1.18,
    spread: 1.24,
    speed: 1.18,
    noise: 0.11,
    ringOpacity: 0.12,
  },
  mist: {
    coreScale: 0.82,
    shellScale: 1.26,
    spread: 1.42,
    speed: 0.9,
    noise: 0.07,
    ringOpacity: 0.05,
  },
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const noise = (x: number, y: number, z: number, t: number) => {
  const a = Math.sin(x * 2.2 + t * 0.7);
  const b = Math.cos(y * 2.8 - t * 0.5);
  const c = Math.sin((z + x) * 1.9 + t * 0.35);
  return (a + b + c) / 3;
};

export default function FlowScene({ audio, weather, hour, active, form, holding, drag }: FlowSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef(audio);
  const weatherRef = useRef(weather);
  const hourRef = useRef(hour);
  const activeRef = useRef(active);
  const formRef = useRef(form);
  const holdingRef = useRef(holding);
  const dragRef = useRef(drag);

  useEffect(() => {
    audioRef.current = audio;
  }, [audio]);

  useEffect(() => {
    weatherRef.current = weather;
  }, [weather]);

  useEffect(() => {
    hourRef.current = hour;
  }, [hour]);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  useEffect(() => {
    holdingRef.current = holding;
  }, [holding]);

  useEffect(() => {
    dragRef.current = drag;
  }, [drag]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) {
      return;
    }

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.8));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2("#02030a", 0.18);

    const camera = new THREE.PerspectiveCamera(40, mount.clientWidth / Math.max(mount.clientHeight, 1), 0.1, 100);
    camera.position.set(0, 0.1, 7.4);

    const ambientLight = new THREE.AmbientLight("#94a3ff", 0.9);
    const keyLight = new THREE.PointLight("#8bd8ff", 8, 20, 2);
    keyLight.position.set(3.5, 2.8, 5.2);
    const rimLight = new THREE.PointLight("#ffc07d", 5, 16, 2);
    rimLight.position.set(-4, -2, 3.2);
    scene.add(ambientLight, keyLight, rimLight);

    const organism = new THREE.Group();
    scene.add(organism);

    const coreGeometry = new THREE.IcosahedronGeometry(1.35, 5);
    const coreBase = Float32Array.from(coreGeometry.getAttribute("position").array as ArrayLike<number>);
    const coreMaterial = new THREE.MeshPhysicalMaterial({
      color: "#9be3ff",
      emissive: "#0d385c",
      emissiveIntensity: 1.1,
      roughness: 0.16,
      metalness: 0.2,
      transparent: true,
      opacity: 0.9,
      clearcoat: 1,
      clearcoatRoughness: 0.2,
      side: THREE.DoubleSide,
    });
    const coreMesh = new THREE.Mesh(coreGeometry, coreMaterial);
    organism.add(coreMesh);

    const shellGeometry = new THREE.IcosahedronGeometry(1.78, 4);
    const shellBase = Float32Array.from(shellGeometry.getAttribute("position").array as ArrayLike<number>);
    const shellMaterial = new THREE.PointsMaterial({
      color: "#d8f6ff",
      size: 0.04,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shell = new THREE.Points(shellGeometry, shellMaterial);
    organism.add(shell);

    const ringGeometry = new THREE.TorusGeometry(2.2, 0.028, 18, 160);
    const ringMaterial = new THREE.MeshBasicMaterial({
      color: "#9be3ff",
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    ring.rotation.x = Math.PI / 2.25;
    ring.rotation.y = 0.45;
    organism.add(ring);

    const particleCount = 900;
    const particleGeometry = new THREE.BufferGeometry();
    const particlePositions = new Float32Array(particleCount * 3);
    particleGeometry.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3));

    const seeds: ParticleSeeds = {
      radius: new Float32Array(particleCount),
      theta: new Float32Array(particleCount),
      phi: new Float32Array(particleCount),
      speed: new Float32Array(particleCount),
      phase: new Float32Array(particleCount),
    };

    for (let index = 0; index < particleCount; index += 1) {
      seeds.radius[index] = 1.8 + Math.random() * 2.4;
      seeds.theta[index] = Math.random() * Math.PI * 2;
      seeds.phi[index] = Math.acos(1 - 2 * Math.random());
      seeds.speed[index] = 0.2 + Math.random() * 0.35;
      seeds.phase[index] = Math.random() * Math.PI * 2;
    }

    const particleMaterial = new THREE.PointsMaterial({
      color: "#86d5ff",
      size: 0.026,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const particleField = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particleField);

    const clock = new THREE.Clock();
    const motion: MotionState = {
      ...FORM_PRESETS.seed,
      pull: 0,
      dragX: 0,
      dragY: 0,
    };

    let frameId = 0;
    let mounted = true;

    const resize = () => {
      const width = mount.clientWidth;
      const height = mount.clientHeight;
      renderer.setSize(width, height);
      camera.aspect = width / Math.max(height, 1);
      camera.updateProjectionMatrix();
    };

    const animate = () => {
      if (!mounted) {
        return;
      }

      frameId = window.requestAnimationFrame(animate);

      const elapsed = clock.getElapsedTime();
      const currentAudio = audioRef.current;
      const currentWeather = weatherRef.current;
      const currentHour = hourRef.current;
      const isActive = activeRef.current;
      const currentForm = formRef.current;
      const isHolding = holdingRef.current;
      const currentDrag = dragRef.current;
      const preset = FORM_PRESETS[currentForm];

      motion.coreScale += (preset.coreScale - motion.coreScale) * 0.05;
      motion.shellScale += (preset.shellScale - motion.shellScale) * 0.05;
      motion.spread += (preset.spread - motion.spread) * 0.05;
      motion.speed += (preset.speed - motion.speed) * 0.05;
      motion.noise += (preset.noise - motion.noise) * 0.05;
      motion.ringOpacity += (preset.ringOpacity - motion.ringOpacity) * 0.05;
      motion.pull += ((isHolding ? 1 : 0) - motion.pull) * 0.08;
      motion.dragX += (currentDrag.x - motion.dragX) * 0.08;
      motion.dragY += (currentDrag.y - motion.dragY) * 0.08;

      const daylight = clamp(Math.sin(((currentHour - 6) / 12) * Math.PI) * 0.5 + 0.5, 0, 1);
      const warmth = clamp((currentWeather.temperature + 4) / 36, 0, 1);
      const wind = clamp(currentWeather.windSpeed / 24, 0, 1);
      const density = clamp(currentWeather.weatherCode / 100, 0, 1);
      const activity = clamp(currentAudio.volume * 2.5 + currentAudio.bass * 0.7 + currentAudio.treble * 0.9, 0, 1);

      const hue = THREE.MathUtils.lerp(0.57, 0.08, warmth * 0.34 + daylight * 0.18);
      const lightness = THREE.MathUtils.lerp(0.42, 0.74, daylight * 0.24 + activity * 0.34 + motion.pull * 0.08);
      const coreColor = new THREE.Color().setHSL(hue, 0.82, lightness);
      const accentColor = new THREE.Color().setHSL(hue + 0.04, 0.95, clamp(lightness + 0.08, 0, 1));
      const warmColor = new THREE.Color().setHSL(hue - 0.1, 0.85, clamp(lightness + 0.04, 0, 1));

      coreMaterial.color.copy(coreColor);
      coreMaterial.emissive.copy(accentColor).multiplyScalar(0.75 + activity * 0.9 + motion.pull * 0.35);
      coreMaterial.emissiveIntensity = 0.8 + activity * 1.6 + motion.pull * 0.8;
      shellMaterial.color.copy(accentColor);
      shellMaterial.opacity = 0.24 + activity * 0.52 + motion.pull * 0.12;
      particleMaterial.color.copy(coreColor);
      particleMaterial.opacity = 0.16 + activity * 0.42 + daylight * 0.15;
      ringMaterial.color.copy(warmColor);
      ringMaterial.opacity = motion.ringOpacity + activity * 0.14;

      const cohesion = 1 - motion.pull * 0.22;
      const coreAttribute = coreGeometry.getAttribute("position") as THREE.BufferAttribute;
      const corePositions = coreAttribute.array as Float32Array;
      const shellAttribute = shellGeometry.getAttribute("position") as THREE.BufferAttribute;
      const shellPositions = shellAttribute.array as Float32Array;
      const pulse = motion.coreScale + (isActive ? 0.03 : 0.01) + currentAudio.volume * 0.18 + motion.pull * 0.06;
      const drift = motion.noise + currentAudio.bass * 0.16 + wind * 0.16;

      for (let index = 0; index < corePositions.length; index += 3) {
        const baseX = coreBase[index];
        const baseY = coreBase[index + 1];
        const baseZ = coreBase[index + 2];
        const length = Math.sqrt(baseX * baseX + baseY * baseY + baseZ * baseZ) || 1;
        const nx = baseX / length;
        const ny = baseY / length;
        const nz = baseZ / length;
        const warp = noise(nx * 2.4, ny * 2.1, nz * 2.2, elapsed * (0.8 + daylight * 0.3));
        const sparkle = Math.sin(elapsed * 3.2 + index * 0.01) * currentAudio.treble * 0.06;
        const offset = warp * drift + sparkle;

        corePositions[index] = baseX * pulse + nx * offset + motion.dragX * 0.08;
        corePositions[index + 1] =
          baseY * pulse + ny * offset + Math.sin(elapsed * 0.8 + nx * 4) * currentAudio.volume * 0.14 - motion.dragY * 0.08;
        corePositions[index + 2] = baseZ * pulse + nz * offset;
      }

      for (let index = 0; index < shellPositions.length; index += 3) {
        const baseX = shellBase[index];
        const baseY = shellBase[index + 1];
        const baseZ = shellBase[index + 2];
        const length = Math.sqrt(baseX * baseX + baseY * baseY + baseZ * baseZ) || 1;
        const nx = baseX / length;
        const ny = baseY / length;
        const nz = baseZ / length;
        const warp = noise(nx * 3.1, ny * 2.8, nz * 2.6, elapsed * 0.95 + 3.4);
        const shellScale = motion.shellScale + activity * 0.11 + density * 0.04 - motion.pull * 0.05;
        const offset = warp * (0.14 + wind * 0.12 + currentAudio.treble * 0.16 + motion.noise * 0.5);

        shellPositions[index] = baseX * shellScale + nx * offset;
        shellPositions[index + 1] = baseY * shellScale + ny * offset;
        shellPositions[index + 2] = baseZ * shellScale + nz * offset;
      }

      coreAttribute.needsUpdate = true;
      shellAttribute.needsUpdate = true;
      coreGeometry.computeVertexNormals();

      const fieldAttribute = particleGeometry.getAttribute("position") as THREE.BufferAttribute;
      const field = fieldAttribute.array as Float32Array;
      const orbitScale = (2.15 + daylight * 0.35 + wind * 0.7) * motion.spread * cohesion;
      const lift = currentAudio.treble * 0.45 + density * 0.28;

      for (let index = 0; index < particleCount; index += 1) {
        const stride = index * 3;
        const theta =
          seeds.theta[index] +
          elapsed * seeds.speed[index] * motion.speed * (0.65 + currentAudio.bass * 0.8) +
          Math.sin(elapsed * 0.45 + seeds.phase[index]) * 0.06;
        const phi = seeds.phi[index] + Math.cos(elapsed * 0.25 + seeds.phase[index]) * (0.05 + wind * 0.04);
        const radius = seeds.radius[index] * (0.9 + activity * 0.28) + Math.sin(elapsed + seeds.phase[index]) * 0.06;

        field[stride] =
          Math.sin(phi) * Math.cos(theta) * radius * orbitScale +
          Math.cos(elapsed * 0.6 + seeds.phase[index]) * 0.1 +
          motion.dragX * 0.45;
        field[stride + 1] =
          Math.cos(phi) * radius * orbitScale +
          Math.sin(elapsed * 0.55 + seeds.phase[index]) * lift -
          motion.dragY * 0.35;
        field[stride + 2] = Math.sin(phi) * Math.sin(theta) * radius * orbitScale;
      }

      fieldAttribute.needsUpdate = true;

      organism.rotation.x = motion.dragY * 0.24;
      organism.rotation.y += 0.002 + currentAudio.bass * 0.018 + motion.dragX * 0.002;
      organism.rotation.z = Math.sin(elapsed * 0.18) * 0.07 + currentAudio.treble * 0.05 - motion.dragX * 0.08;
      organism.position.y = Math.sin(elapsed * 0.62) * (0.18 + currentAudio.volume * 0.45) - motion.dragY * 0.18;
      organism.position.x = Math.cos(elapsed * 0.28) * (0.12 + wind * 0.2) + motion.dragX * 0.22;
      ring.rotation.z += 0.0025 + currentAudio.treble * 0.01;
      ring.scale.setScalar(1 + activity * 0.1 + wind * 0.04 - motion.pull * 0.08);
      particleField.rotation.x = motion.dragY * 0.18;
      particleField.rotation.y -= 0.0008 + wind * 0.008;

      keyLight.color.copy(coreColor);
      keyLight.intensity = 6 + activity * 8 + motion.pull * 2;
      rimLight.color.copy(warmColor);
      rimLight.intensity = 3 + warmth * 4 + currentAudio.treble * 4;

      camera.position.x = Math.sin(elapsed * 0.2) * (0.55 + wind * 0.3) + motion.dragX * 0.7;
      camera.position.y = 0.1 + Math.cos(elapsed * 0.18) * 0.38 - motion.dragY * 0.45;
      camera.position.z = 7.2 - activity * 0.55 - motion.pull * 0.35 + (isActive ? 0 : 0.4);
      camera.lookAt(motion.dragX * 0.45, -motion.dragY * 0.25, 0);

      renderer.render(scene, camera);
    };

    resize();
    animate();
    window.addEventListener("resize", resize);

    return () => {
      mounted = false;
      window.removeEventListener("resize", resize);
      window.cancelAnimationFrame(frameId);
      coreGeometry.dispose();
      shellGeometry.dispose();
      ringGeometry.dispose();
      particleGeometry.dispose();
      coreMaterial.dispose();
      shellMaterial.dispose();
      ringMaterial.dispose();
      particleMaterial.dispose();
      renderer.dispose();

      if (mount.contains(renderer.domElement)) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={mountRef} className="absolute inset-0" />;
}

