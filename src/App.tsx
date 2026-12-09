import { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { MenuModal } from './components/MenuModal';
import { MobileControls } from './components/MobileControls';
import { RobloxTopbar } from './components/RobloxTopbar';
import { TitleOverlay } from './components/TitleOverlay';
import { BaseplateEngine } from './scene/BaseplateEngine';
import type {
  AvatarThemeId,
  BaseplateStyle,
  CameraPreset,
  GamePhase,
  WorldTelemetry,
} from './types/game';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BaseplateEngine | null>(null);

  const [phase, setPhase] = useState<GamePhase>('title');
  const [baseplateStyle, setBaseplateStyle] = useState<BaseplateStyle>('modern');
  const [avatarTheme, setAvatarTheme] = useState<AvatarThemeId>('noob');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('standard');
  const [muted, setMuted] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [showCoords, setShowCoords] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [telemetry, setTelemetry] = useState<WorldTelemetry>({
    studsX: 0,
    studsY: 1,
    studsZ: 0,
    grounded: true,
    climbing: false,
    speed: 0,
    falling: false,
  });

  // Mount Three.js WebGL engine once in an isolated container
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new BaseplateEngine(container, {
      onTelemetry: (t) => setTelemetry(t),
      onContextLost: (lost) => setContextLost(lost),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Sync game phase to engine
  useEffect(() => {
    engineRef.current?.setPhase(phase);
  }, [phase]);

  // Keyboard shortcuts: Enter/Space to start from Title, Esc to toggle Pause Menu
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        soundEngine.unlock();
        soundEngine.playUiClick();
        setPhase('playing');
      } else if (e.code === 'Escape') {
        if (phase === 'playing') {
          soundEngine.playUiClick();
          setPhase('paused');
        } else if (phase === 'paused') {
          soundEngine.playUiClick();
          setPhase('playing');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase]);

  const handleStart = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playUiClick();
    setPhase('playing');
  }, []);

  const handleRespawn = useCallback(() => {
    soundEngine.unlock();
    engineRef.current?.respawn();
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      if (!next) {
        soundEngine.unlock();
        soundEngine.playUiClick();
      }
      return next;
    });
  }, []);

  const handleChangeBaseplateStyle = useCallback((style: BaseplateStyle) => {
    soundEngine.playUiClick();
    setBaseplateStyle(style);
    engineRef.current?.setBaseplateStyle(style);
  }, []);

  const handleChangeAvatarTheme = useCallback((theme: AvatarThemeId) => {
    soundEngine.playUiClick();
    setAvatarTheme(theme);
    engineRef.current?.setAvatarTheme(theme);
  }, []);

  const handleChangeCameraPreset = useCallback((preset: CameraPreset) => {
    soundEngine.playUiClick();
    setCameraPreset(preset);
    engineRef.current?.setCameraPreset(preset);
  }, []);

  const handleMove = useCallback((x: number, y: number) => {
    engineRef.current?.setStickInput(x, y);
  }, []);

  const handleJumpChange = useCallback((pressed: boolean) => {
    engineRef.current?.setJumpInput(pressed);
  }, []);

  const handleOrbit = useCallback((dx: number, dy: number) => {
    engineRef.current?.orbitCamera(dx, dy);
  }, []);

  const handleZoom = useCallback((delta: number) => {
    engineRef.current?.zoomCamera(delta);
  }, []);

  return (
    <main className="relative h-full w-full overflow-hidden bg-[#8CC6FF]">
      {/* Isolated Three.js WebGL Mount Container */}
      <div ref={mountRef} className="h-full w-full" />

      {/* Title Screen */}
      {phase === 'title' && <TitleOverlay onStart={handleStart} />}

      {/* Active Gameplay HUD & Multi-Touch Mobile Controls */}
      {phase !== 'title' && (
        <>
          <MobileControls
            visible={phase === 'playing' && !hudHidden}
            onMove={handleMove}
            onJumpChange={handleJumpChange}
            onOrbit={handleOrbit}
            onZoom={handleZoom}
          />

          <RobloxTopbar
            hudHidden={hudHidden}
            muted={muted}
            showCoords={showCoords}
            telemetry={telemetry}
            onOpenMenu={() => {
              soundEngine.playUiClick();
              setPhase('paused');
            }}
            onRespawn={handleRespawn}
            onToggleMute={handleToggleMute}
            onToggleHud={() => {
              soundEngine.playUiClick();
              setHudHidden((h) => !h);
            }}
          />
        </>
      )}

      {/* Pause / Settings Menu */}
      {phase === 'paused' && (
        <MenuModal
          baseplateStyle={baseplateStyle}
          avatarTheme={avatarTheme}
          cameraPreset={cameraPreset}
          muted={muted}
          showCoords={showCoords}
          onClose={() => {
            soundEngine.playUiClick();
            setPhase('playing');
          }}
          onRespawn={handleRespawn}
          onChangeBaseplateStyle={handleChangeBaseplateStyle}
          onChangeAvatarTheme={handleChangeAvatarTheme}
          onChangeCameraPreset={handleChangeCameraPreset}
          onToggleMute={handleToggleMute}
          onToggleCoords={() => {
            soundEngine.playUiClick();
            setShowCoords((c) => !c);
          }}
        />
      )}

      {/* Graceful WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#151920]/95 p-6 text-center text-white">
          <h2 className="text-xl font-bold">Graphics Context Paused</h2>
          <p className="mt-2 max-w-xs text-sm text-slate-300">
            The 3D viewport was interrupted by your device. Tap below to reload the baseplate.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 min-h-[44px] rounded-xl bg-white px-6 py-2.5 text-sm font-bold text-slate-900"
          >
            Reload Baseplate
          </button>
        </div>
      )}
    </main>
  );
}
