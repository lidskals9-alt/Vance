export type GamePhase = 'title' | 'playing' | 'paused';

export type BaseplateStyle = 'modern' | 'classic';

export type AvatarThemeId = 'noob' | 'slate' | 'crimson' | 'mint';

export type CameraPreset = 'close' | 'standard' | 'wide';

export interface AvatarTheme {
  id: AvatarThemeId;
  label: string;
  skin: number;
  torso: number;
  legs: number;
  accent: number;
  swatch: string;
}

export const AVATAR_THEMES: Record<AvatarThemeId, AvatarTheme> = {
  noob: {
    id: 'noob',
    label: 'Classic',
    skin: 0xf5cd30,
    torso: 0x0d69ac,
    legs: 0xa4bd47,
    accent: 0x1b2a35,
    swatch: '#F5CD30',
  },
  slate: {
    id: 'slate',
    label: 'Builder',
    skin: 0xf2c9a0,
    torso: 0x3b4252,
    legs: 0x242933,
    accent: 0xff8c24,
    swatch: '#3B4252',
  },
  crimson: {
    id: 'crimson',
    label: 'Brick Red',
    skin: 0xf4d2b0,
    torso: 0xc4281c,
    legs: 0x2c3038,
    accent: 0xf2f3f5,
    swatch: '#C4281C',
  },
  mint: {
    id: 'mint',
    label: 'Seafoam',
    skin: 0xf0c7a4,
    torso: 0x1f8a70,
    legs: 0x263238,
    accent: 0xd8f3dc,
    swatch: '#1F8A70',
  },
};

export interface WorldTelemetry {
  studsX: number;
  studsY: number;
  studsZ: number;
  grounded: boolean;
  climbing: boolean;
  speed: number;
  falling: boolean;
}
