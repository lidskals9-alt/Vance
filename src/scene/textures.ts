import * as THREE from 'three';
import type { BaseplateStyle } from '../types/game';

export interface BaseplateTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export function createBaseplateTextures(
  style: BaseplateStyle,
  maxAnisotropy: number,
  repeatCount: number,
): BaseplateTextureSet {
  // 512x512 canvas representing a 4x4 grid of studs (128px per stud)
  const size = 512;
  const cells = 4;
  const cellPx = size / cells;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const isModern = style === 'modern';
  const baseFill = isModern ? '#757B84' : '#63666A';
  const gridLineColor = isModern ? 'rgba(42, 47, 54, 0.22)' : 'rgba(26, 28, 31, 0.32)';
  const outerGridColor = isModern ? 'rgba(34, 39, 46, 0.34)' : 'rgba(20, 22, 25, 0.45)';

  // Base fill
  cCtx.fillStyle = baseFill;
  cCtx.fillRect(0, 0, size, size);

  // Neutral low-height base for bump & matte plastic roughness
  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = isModern ? '#C2C2C2' : '#AEAEAE';
  rCtx.fillRect(0, 0, size, size);

  // Subtle plastic grain micro-variation
  for (let i = 0; i < 1400; i++) {
    const x = (i * 73) % size;
    const y = (i * 137) % size;
    cCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.02)';
    cCtx.fillRect(x, y, 2, 2);
  }

  // Subtle tile grid lines (1-stud & 4-stud boundary)
  cCtx.lineWidth = 2;
  for (let i = 0; i <= cells; i++) {
    const pos = i * cellPx;
    cCtx.strokeStyle = i === 0 || i === cells ? outerGridColor : gridLineColor;
    cCtx.beginPath();
    cCtx.moveTo(pos, 0);
    cCtx.lineTo(pos, size);
    cCtx.stroke();

    cCtx.beginPath();
    cCtx.moveTo(0, pos);
    cCtx.lineTo(size, pos);
    cCtx.stroke();
  }

  // Draw crisp raised circular studs in each cell
  const studRadius = cellPx * 0.295;
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const cx = col * cellPx + cellPx * 0.5;
      const cy = row * cellPx + cellPx * 0.5;

      // Drop shadow under stud
      cCtx.fillStyle = isModern ? 'rgba(20, 24, 30, 0.28)' : 'rgba(12, 14, 18, 0.42)';
      cCtx.beginPath();
      cCtx.arc(cx + 1.5, cy + 2.5, studRadius + 2, 0, Math.PI * 2);
      cCtx.fill();

      // Stud rim gradient
      const rimGrad = cCtx.createLinearGradient(
        cx - studRadius,
        cy - studRadius,
        cx + studRadius,
        cy + studRadius,
      );
      if (isModern) {
        rimGrad.addColorStop(0, '#969DA7');
        rimGrad.addColorStop(0.5, '#7C828C');
        rimGrad.addColorStop(1, '#585E67');
      } else {
        rimGrad.addColorStop(0, '#8A8E94');
        rimGrad.addColorStop(0.5, '#6C7075');
        rimGrad.addColorStop(1, '#474A4E');
      }
      cCtx.fillStyle = rimGrad;
      cCtx.beginPath();
      cCtx.arc(cx, cy, studRadius, 0, Math.PI * 2);
      cCtx.fill();

      // Flat stud top cap
      cCtx.fillStyle = isModern ? '#7C838D' : '#6A6E73';
      cCtx.beginPath();
      cCtx.arc(cx, cy, studRadius * 0.84, 0, Math.PI * 2);
      cCtx.fill();

      // Subtle inner ring / bevel
      cCtx.strokeStyle = isModern ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.22)';
      cCtx.lineWidth = 1.5;
      cCtx.beginPath();
      cCtx.arc(cx, cy, studRadius * 0.84, Math.PI * 0.85, Math.PI * 1.9);
      cCtx.stroke();

      if (!isModern) {
        // Classic subtle recessed ring mark on top of stud
        cCtx.strokeStyle = 'rgba(25, 28, 32, 0.22)';
        cCtx.lineWidth = 2;
        cCtx.beginPath();
        cCtx.arc(cx, cy, studRadius * 0.48, 0, Math.PI * 2);
        cCtx.stroke();
      }

      // Bump map: bright raised cylinder plateau
      const bumpGrad = bCtx.createRadialGradient(
        cx,
        cy,
        studRadius * 0.72,
        cx,
        cy,
        studRadius + 2,
      );
      bumpGrad.addColorStop(0, '#EDEDED');
      bumpGrad.addColorStop(0.7, '#D8D8D8');
      bumpGrad.addColorStop(1, '#404040');
      bCtx.fillStyle = bumpGrad;
      bCtx.beginPath();
      bCtx.arc(cx, cy, studRadius + 2, 0, Math.PI * 2);
      bCtx.fill();

      // Roughness map: stud tops slightly smoother/glossier than recessed floor
      rCtx.fillStyle = '#787878';
      rCtx.beginPath();
      rCtx.arc(cx, cy, studRadius * 0.9, 0, Math.PI * 2);
      rCtx.fill();
    }
  }

  const configure = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatCount, repeatCount);
    tex.anisotropy = maxAnisotropy;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: configure(colorCanvas, true),
    bumpMap: configure(bumpCanvas, false),
    roughnessMap: configure(roughCanvas, false),
  };
}

export function createSpawnDecalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;

  // Slate pad background
  ctx.fillStyle = '#333942';
  ctx.fillRect(0, 0, size, size);

  // Subtle recessed border ring
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, size - 36, size - 36);

  // Classic Roblox SpawnLocation sunburst rays
  const rayCount = 12;
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < rayCount; i++) {
    ctx.save();
    ctx.rotate((i / rayCount) * Math.PI * 2);
    ctx.fillStyle = '#E8EDF5';
    ctx.beginPath();
    ctx.moveTo(-10, -108);
    ctx.lineTo(10, -108);
    ctx.lineTo(20, -196);
    ctx.lineTo(-20, -196);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Outer crisp white ring
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 20;
  ctx.beginPath();
  ctx.arc(cx, cy, 114, 0, Math.PI * 2);
  ctx.stroke();

  // Inner circle
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.arc(cx, cy, 46, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createAvatarFaceTexture(
  skinHex: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const color = new THREE.Color(skinHex);
  ctx.fillStyle = `#${color.getHexString()}`;
  ctx.fillRect(0, 0, size, size);

  // Classic friendly Roblox smile face (:))
  ctx.fillStyle = '#181B20';

  // Left eye
  ctx.beginPath();
  ctx.ellipse(86, 102, 13, 19, 0, 0, Math.PI * 2);
  ctx.fill();

  // Right eye
  ctx.beginPath();
  ctx.ellipse(170, 102, 13, 19, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle eye specular glint
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.beginPath();
  ctx.arc(82, 95, 3.5, 0, Math.PI * 2);
  ctx.arc(166, 95, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Friendly curved smile
  ctx.strokeStyle = '#181B20';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(128, 126, 46, Math.PI * 0.18, Math.PI * 0.82);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    8,
    size / 2,
    size / 2,
    size / 2,
  );
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.55)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.22)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createLabWallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Clean off-white laboratory composite wall panel
  ctx.fillStyle = '#DCE3EC';
  ctx.fillRect(0, 0, size, size);

  // Subtle vertical & horizontal modular panel seams
  ctx.strokeStyle = 'rgba(40, 54, 72, 0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  ctx.strokeStyle = 'rgba(40, 54, 72, 0.12)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  // Corner mounting rivets
  ctx.fillStyle = '#8FA0B5';
  const rPts = [
    [20, 20],
    [size - 20, 20],
    [20, size - 20],
    [size - 20, size - 20],
  ];
  for (const [rx, ry] of rPts) {
    ctx.beginPath();
    ctx.arc(rx, ry, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle cyan calibration accent stripe near middle
  ctx.fillStyle = 'rgba(14, 165, 233, 0.28)';
  ctx.fillRect(0, size * 0.48, size, 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createLabClimbTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const ctx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  // Dark anodized titanium climb surface with horizontal grip ribs
  ctx.fillStyle = '#252D38';
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#383838';
  bCtx.fillRect(0, 0, size, size);

  const ribCount = 8;
  const step = size / ribCount;
  for (let i = 0; i < ribCount; i++) {
    const y = i * step;
    // Recessed groove shadow
    ctx.fillStyle = '#181E26';
    ctx.fillRect(0, y, size, 10);

    // Raised metallic grip slat
    ctx.fillStyle = '#343F4E';
    ctx.fillRect(14, y + 12, size - 28, step - 20);

    // Bright highlight edge on top of slat
    ctx.fillStyle = 'rgba(186, 230, 253, 0.24)';
    ctx.fillRect(14, y + 12, size - 28, 4);

    bCtx.fillStyle = '#DCDCDC';
    bCtx.fillRect(14, y + 12, size - 28, step - 20);
  }

  // Side safety chevron markings so climb walls read clearly on mobile
  ctx.fillStyle = '#0EA5E9';
  ctx.fillRect(0, 0, 10, size);
  ctx.fillRect(size - 10, 0, 10, size);

  const map = new THREE.CanvasTexture(cCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

