import { Component, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, OrbitControls, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import auroraModelUrl from "../assets/Aurora.glb";

function detectWebGLSupport() {
  if (typeof window === "undefined") return true;

  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      canvas.getContext("webgl2") ||
        canvas.getContext("webgl") ||
        canvas.getContext("experimental-webgl")
    );
  } catch {
    return false;
  }
}

function AvatarFallback({ status }) {
  return (
    <div className="avatar-fallback" role="img" aria-label="Robot avatar fallback">
      <div className="avatar-fallback-head">
        <div className="avatar-fallback-eyes">
          <span />
          <span />
        </div>
      </div>
      <p className="avatar-fallback-label">3D avatar unavailable in this browser environment.</p>
      <p className="avatar-fallback-status">Status: {status}</p>
    </div>
  );
}

class CanvasErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError?.();
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }

    return this.props.children;
  }
}

function RobotModel({ status, visemeStrength, accentColor }) {
  const groupRef = useRef();
  const fallbackHeadRef = useRef();
  const fallbackMouthRef = useRef();
  const leftEyeRef = useRef();
  const rightEyeRef = useRef();
  const ledRef = useRef();
  const morphLipTargetsRef = useRef([]);
  const jawBonesRef = useRef([]);
  const hasGlbLipRigRef = useRef(false);
  const [blink, setBlink] = useState(0);
  const [targetBlink, setTargetBlink] = useState(0);
  const [headTiltTarget, setHeadTiltTarget] = useState(0);

  let gltfScene = null;
  try {
    const gltf = useGLTF(auroraModelUrl);
    gltfScene = gltf.scene;
  } catch {
    gltfScene = null;
  }

  const LED_COLORS = useMemo(
    () => ({
      idle: new THREE.Color(accentColor || "#4c73ff"),
      thinking: new THREE.Color("#ffd54a"),
      speaking: new THREE.Color(accentColor || "#4c73ff"),
      listening: new THREE.Color("#76d6ff"),
    }),
    [accentColor]
  );

  useEffect(() => {
    morphLipTargetsRef.current = [];
    jawBonesRef.current = [];
    hasGlbLipRigRef.current = false;

    if (!gltfScene) return;

    gltfScene.traverse((node) => {
      if (node?.isBone && /(jaw|chin|mouth)/i.test(node.name || "")) {
        jawBonesRef.current.push(node);
      }

      if (!node?.morphTargetDictionary || !node?.morphTargetInfluences) return;

      Object.entries(node.morphTargetDictionary).forEach(([name, index]) => {
        if (typeof index !== "number") return;

        if (/(viseme|mouth|jaw|lip|open)/i.test(name)) {
          morphLipTargetsRef.current.push({
            influences: node.morphTargetInfluences,
            index,
            name,
          });
        }
      });
    });

    hasGlbLipRigRef.current =
      morphLipTargetsRef.current.length > 0 || jawBonesRef.current.length > 0;
  }, [gltfScene]);

  useEffect(() => {
    let timeoutId;

    const scheduleBlink = () => {
      const nextMs = 4000 + Math.random() * 2000;
      timeoutId = setTimeout(() => {
        setTargetBlink(1);
        setTimeout(() => setTargetBlink(0), 120);
        scheduleBlink();
      }, nextMs);
    };

    scheduleBlink();
    return () => clearTimeout(timeoutId);
  }, []);

  useEffect(() => {
    if (status === "listening") {
      setHeadTiltTarget(0.18);
      return;
    }
    setHeadTiltTarget(0.05);
  }, [status]);

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();

    if (groupRef.current) {
      const breathing = Math.sin(t * 1.4) * 0.015;
      groupRef.current.position.y = THREE.MathUtils.lerp(groupRef.current.position.y, breathing, 0.06);
      groupRef.current.rotation.y = THREE.MathUtils.lerp(
        groupRef.current.rotation.y,
        Math.sin(t * 0.55) * 0.06,
        0.05
      );
      groupRef.current.rotation.x = THREE.MathUtils.lerp(groupRef.current.rotation.x, headTiltTarget, 0.03);
    }

    const blinkLerp = THREE.MathUtils.clamp(delta * 12, 0, 1);
    const blinkValue = THREE.MathUtils.lerp(blink, targetBlink, blinkLerp);
    setBlink(blinkValue);

    const mouthTarget = status === "speaking" ? THREE.MathUtils.clamp(visemeStrength, 0.05, 0.9) : 0;

    if (hasGlbLipRigRef.current) {
      for (const target of morphLipTargetsRef.current) {
        const name = String(target.name || "").toLowerCase();
        const weight = /viseme|open|jaw/.test(name) ? 1 : 0.8;
        const desired = mouthTarget * weight;
        target.influences[target.index] = THREE.MathUtils.lerp(
          target.influences[target.index] || 0,
          desired,
          0.28
        );
      }

      for (const bone of jawBonesRef.current) {
        bone.rotation.x = THREE.MathUtils.lerp(bone.rotation.x, -mouthTarget * 0.5, 0.25);
      }
    }

    if (fallbackMouthRef.current) {
      fallbackMouthRef.current.scale.y = THREE.MathUtils.lerp(
        fallbackMouthRef.current.scale.y,
        0.25 + mouthTarget * 0.9,
        0.2
      );
    }

    if (fallbackHeadRef.current) {
      fallbackHeadRef.current.rotation.z = THREE.MathUtils.lerp(
        fallbackHeadRef.current.rotation.z,
        Math.sin(t * 0.7) * 0.02,
        0.06
      );
    }

    if (leftEyeRef.current && rightEyeRef.current) {
      const eyeScaleY = 1 - blinkValue * 0.9;
      leftEyeRef.current.scale.y = THREE.MathUtils.lerp(leftEyeRef.current.scale.y, eyeScaleY, 0.24);
      rightEyeRef.current.scale.y = THREE.MathUtils.lerp(rightEyeRef.current.scale.y, eyeScaleY, 0.24);
    }

    if (ledRef.current?.material?.emissive) {
      const base = LED_COLORS[status] || LED_COLORS.idle;
      const pulse = status === "thinking" ? 0.35 + Math.sin(t * 4.0) * 0.2 : 0.2;
      ledRef.current.material.emissive.lerp(base, 0.12);
      ledRef.current.material.emissiveIntensity = THREE.MathUtils.lerp(
        ledRef.current.material.emissiveIntensity,
        0.8 + pulse,
        0.1
      );
      ledRef.current.material.color.lerp(base, 0.08);
    }
  });

  return (
    <group ref={groupRef} position={[0, -0.7, 0]}>
      {gltfScene ? (
        <primitive object={gltfScene} scale={1.1} />
      ) : (
        <group>
          <mesh ref={fallbackHeadRef} position={[0, 1.2, 0]}>
            <boxGeometry args={[0.95, 0.72, 0.74]} />
            <meshStandardMaterial color="#9aa8d6" metalness={0.72} roughness={0.28} />
          </mesh>

          <mesh position={[0, 1.2, 0.39]}>
            <boxGeometry args={[0.74, 0.28, 0.06]} />
            <meshStandardMaterial color="#0b1022" emissive="#0c1224" emissiveIntensity={0.7} />
          </mesh>

          <mesh ref={leftEyeRef} position={[-0.17, 1.2, 0.43]}>
            <boxGeometry args={[0.16, 0.09, 0.03]} />
            <meshStandardMaterial color="#82d4ff" emissive="#82d4ff" emissiveIntensity={0.9} />
          </mesh>

          <mesh ref={rightEyeRef} position={[0.17, 1.2, 0.43]}>
            <boxGeometry args={[0.16, 0.09, 0.03]} />
            <meshStandardMaterial color="#82d4ff" emissive="#82d4ff" emissiveIntensity={0.9} />
          </mesh>

          <mesh position={[0, 1.67, 0]}>
            <cylinderGeometry args={[0.02, 0.02, 0.17, 12]} />
            <meshStandardMaterial color="#c6d0f0" metalness={0.8} roughness={0.2} />
          </mesh>

          <mesh position={[0, 1.79, 0]}>
            <sphereGeometry args={[0.06, 20, 20]} />
            <meshStandardMaterial color="#6cbcff" emissive="#6cbcff" emissiveIntensity={0.9} />
          </mesh>

          <mesh ref={fallbackMouthRef} position={[0, 1.03, 0.42]}>
            <boxGeometry args={[0.24, 0.08, 0.03]} />
            <meshStandardMaterial color="#0f1530" emissive="#4b78ff" emissiveIntensity={0.6} />
          </mesh>

          <mesh position={[0, 0.46, 0]}>
            <boxGeometry args={[0.98, 1.05, 0.62]} />
            <meshStandardMaterial color="#21356c" metalness={0.55} roughness={0.35} />
          </mesh>

          <mesh position={[-0.66, 0.5, 0]} rotation={[0, 0, -0.14]}>
            <capsuleGeometry args={[0.11, 0.55, 8, 12]} />
            <meshStandardMaterial color="#2c427f" metalness={0.55} roughness={0.35} />
          </mesh>

          <mesh position={[0.66, 0.5, 0]} rotation={[0, 0, 0.14]}>
            <capsuleGeometry args={[0.11, 0.55, 8, 12]} />
            <meshStandardMaterial color="#2c427f" metalness={0.55} roughness={0.35} />
          </mesh>

          <mesh position={[-0.24, -0.34, 0]}>
            <capsuleGeometry args={[0.1, 0.46, 8, 12]} />
            <meshStandardMaterial color="#1a294f" metalness={0.55} roughness={0.35} />
          </mesh>

          <mesh position={[0.24, -0.34, 0]}>
            <capsuleGeometry args={[0.1, 0.46, 8, 12]} />
            <meshStandardMaterial color="#1a294f" metalness={0.55} roughness={0.35} />
          </mesh>

          <mesh ref={ledRef} position={[0, 0.48, 0.35]}>
            <circleGeometry args={[0.1, 24]} />
            <meshStandardMaterial
              color={accentColor || "#4c73ff"}
              emissive={accentColor || "#4c73ff"}
              emissiveIntensity={1}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}

export default function RobotAvatar({ status, visemeStrength, accentColor }) {
  const [canvasFailed, setCanvasFailed] = useState(false);
  const canUseWebGL = useMemo(() => detectWebGLSupport(), []);

  if (!canUseWebGL || canvasFailed) {
    return <AvatarFallback status={status} />;
  }

  return (
    <CanvasErrorBoundary fallback={<AvatarFallback status={status} />} onError={() => setCanvasFailed(true)}>
      <Canvas camera={{ position: [0, 1.4, 2.4], fov: 45 }}>
        <ambientLight intensity={0.5} />
        <directionalLight position={[2, 3, 2]} intensity={1.1} />
        <Suspense fallback={null}>
          <Environment preset="city" />
          <RobotModel status={status} visemeStrength={visemeStrength} accentColor={accentColor} />
        </Suspense>
        <OrbitControls enablePan={false} maxPolarAngle={Math.PI / 1.9} minPolarAngle={Math.PI / 3} />
      </Canvas>
    </CanvasErrorBoundary>
  );
}
