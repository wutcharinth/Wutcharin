import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { sceneBus } from './sceneBus';

const BASE_Z = 14;

/**
 * Fixed-distance cinema camera with pointer parallax, organic subtle
 * breathing, and micro-roll damping. Keeps z=BASE_Z locked so DOM labels
 * projected onto z=0 retain exact screen registration.
 */
export default function CameraRig() {
    const target = useRef(new THREE.Vector3(0, 0, BASE_Z));
    const roll = useRef(0);
    const camera = useThree((s) => s.camera);

    useEffect(() => {
        const v = new THREE.Vector3();
        sceneBus.project = (x, y, z) => {
            v.set(x, y, z).project(camera);
            return [(v.x + 1) * 50, (1 - v.y) * 50];
        };
        return () => {
            sceneBus.project = null;
        };
    }, [camera]);

    useFrame(({ camera, clock }, rawDelta) => {
        const delta = Math.min(rawDelta, 1 / 20);
        const { x, y } = sceneBus.pointer;
        const t = clock.elapsedTime;

        const breathX = Math.sin(t * 0.28) * 0.06;
        const breathY = Math.cos(t * 0.21) * 0.045;

        target.current.set(
            x * 0.78 + breathX,
            y * 0.48 + breathY,
            BASE_Z,
        );
        camera.position.lerp(target.current, Math.min(1, delta * 2.4));
        camera.lookAt(0, 0, 0);

        // Subtle horizontal micro-bank for optical lens realism
        const desiredRoll = -x * 0.018;
        roll.current += (desiredRoll - roll.current) * Math.min(1, delta * 3.0);
        camera.rotation.z += roll.current;
    });

    return null;
}
