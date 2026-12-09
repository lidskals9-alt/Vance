import React, { useRef, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';

interface MobileControlsProps {
  visible: boolean;
  onMove: (x: number, y: number) => void;
  onJumpChange: (pressed: boolean) => void;
  onOrbit: (dx: number, dy: number) => void;
  onZoom: (delta: number) => void;
}

const MAX_RADIUS = 44;
const DEADZONE = 0.12;

export const MobileControls: React.FC<MobileControlsProps> = ({
  visible,
  onMove,
  onJumpChange,
  onOrbit,
  onZoom,
}) => {
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [stickActive, setStickActive] = useState(false);
  const [jumpActive, setJumpActive] = useState(false);

  const stickZoneRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const stickOrigin = useRef({ x: 0, y: 0 });

  const jumpPointerId = useRef<number | null>(null);

  // Multi-touch camera pointers (supports 1-finger orbit & 2-finger pinch zoom)
  const camPointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const prevPinchDist = useRef<number | null>(null);

  const updateStickPosition = (clientX: number, clientY: number) => {
    const dx = clientX - stickOrigin.current.x;
    const dy = clientY - stickOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, MAX_RADIUS);
    const angle = Math.atan2(dy, dx);

    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    setKnobOffset({ x: kx, y: ky });

    const norm = clamped / MAX_RADIUS;
    if (norm < DEADZONE) {
      onMove(0, 0);
    } else {
      const scaled = (norm - DEADZONE) / (1 - DEADZONE);
      onMove((kx / MAX_RADIUS) * (scaled / norm), (ky / MAX_RADIUS) * (scaled / norm));
    }
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!visible || stickPointerId.current !== null) return;
    e.stopPropagation();
    soundEngine.unlock();
    e.currentTarget.setPointerCapture(e.pointerId);
    stickPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    stickOrigin.current = {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
    };
    setStickActive(true);
    updateStickPosition(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== stickPointerId.current) return;
    e.stopPropagation();
    updateStickPosition(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== stickPointerId.current) return;
    e.stopPropagation();
    stickPointerId.current = null;
    setStickActive(false);
    setKnobOffset({ x: 0, y: 0 });
    onMove(0, 0);
  };

  const handleJumpDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!visible) return;
    e.stopPropagation();
    soundEngine.unlock();
    e.currentTarget.setPointerCapture(e.pointerId);
    jumpPointerId.current = e.pointerId;
    setJumpActive(true);
    onJumpChange(true);
  };

  const handleJumpUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== jumpPointerId.current) return;
    e.stopPropagation();
    jumpPointerId.current = null;
    setJumpActive(false);
    onJumpChange(false);
  };

  const getPinchDistance = (): number | null => {
    if (camPointers.current.size !== 2) return null;
    const pts = Array.from(camPointers.current.values());
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  };

  const handleCameraDown = (e: React.PointerEvent<HTMLDivElement>) => {
    soundEngine.unlock();
    e.currentTarget.setPointerCapture(e.pointerId);
    camPointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    prevPinchDist.current = getPinchDistance();
  };

  const handleCameraMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const prev = camPointers.current.get(e.pointerId);
    if (!prev) return;

    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    camPointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (camPointers.current.size === 1) {
      onOrbit(dx, dy);
    } else if (camPointers.current.size === 2) {
      const dist = getPinchDistance();
      if (dist !== null && prevPinchDist.current !== null) {
        const delta = prevPinchDist.current - dist;
        onZoom(delta * 0.035);
      }
      prevPinchDist.current = dist;
    }
  };

  const handleCameraUp = (e: React.PointerEvent<HTMLDivElement>) => {
    camPointers.current.delete(e.pointerId);
    prevPinchDist.current = getPinchDistance();
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    onZoom(e.deltaY * 0.012);
  };

  return (
    <div
      className="fixed inset-0 z-10 touch-none select-none"
      onPointerDown={handleCameraDown}
      onPointerMove={handleCameraMove}
      onPointerUp={handleCameraUp}
      onPointerCancel={handleCameraUp}
      onWheel={handleWheel}
      aria-label="Camera look area"
    >
      {visible && (
        <>
          {/* Left-hand Dynamic Thumbstick */}
          <div
            ref={stickZoneRef}
            onPointerDown={handleStickDown}
            onPointerMove={handleStickMove}
            onPointerUp={handleStickUp}
            onPointerCancel={handleStickUp}
            className="fixed bottom-6 left-5 z-20 flex h-36 w-36 items-center justify-center touch-none"
            role="application"
            aria-label="Movement thumbstick"
          >
            <div
              className={`relative flex h-28 w-28 items-center justify-center rounded-full border-2 transition-colors duration-150 ${
                stickActive
                  ? 'border-white/55 bg-[#11151B]/38'
                  : 'border-white/30 bg-[#11151B]/24'
              }`}
            >
              {/* Directional subtle tick marks */}
              <span className="pointer-events-none absolute top-2 h-1.5 w-0.5 rounded-full bg-white/30" />
              <span className="pointer-events-none absolute bottom-2 h-1.5 w-0.5 rounded-full bg-white/30" />
              <span className="pointer-events-none absolute left-2 h-0.5 w-1.5 rounded-full bg-white/30" />
              <span className="pointer-events-none absolute right-2 h-0.5 w-1.5 rounded-full bg-white/30" />

              {/* Thumbstick inner knob */}
              <div
                className={`pointer-events-none h-12 w-12 rounded-full border border-white/60 shadow-lg transition-opacity duration-150 ${
                  stickActive ? 'bg-white/90 opacity-100' : 'bg-white/75 opacity-85'
                }`}
                style={{
                  transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
                }}
              />
            </div>
          </div>

          {/* Right-hand Jump Button */}
          <button
            type="button"
            onPointerDown={handleJumpDown}
            onPointerUp={handleJumpUp}
            onPointerCancel={handleJumpUp}
            aria-label="Jump"
            className={`fixed right-6 bottom-8 z-20 flex h-20 w-20 items-center justify-center rounded-full border-2 shadow-lg transition-transform duration-100 touch-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
              jumpActive
                ? 'scale-92 border-white/75 bg-white/35 text-white'
                : 'scale-100 border-white/35 bg-[#11151B]/30 text-white/90 hover:bg-[#11151B]/42'
            }`}
          >
            <svg
              width="32"
              height="32"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 19V5" />
              <path d="m5 12 7-7 7 7" />
            </svg>
          </button>
        </>
      )}
    </div>
  );
};
