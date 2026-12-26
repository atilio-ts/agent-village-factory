import * as Phaser from 'phaser';
import { dismissStartupLoader, setStartupStatus } from '../startupLoader';
import { eventBridge } from '../EventBridge';
import { addCrispText } from '../text';
import {
  AURA, CRITTER_SHEET, DOVE_SHEET, SCARECROW_SHEET, CRITTER_SIZE, FRAME_H, FRAME_W, PERSON_ROLES, STATIC_IMAGES, charSheetPath, charTextureKey,
} from '../themes/village16';
import { LOCAL_DIR, buildRoleSheet, localArt, setAvatarUrl, type PackCell, type Pixels } from '../themes/localArt';
import type { PersonRole } from '../data/roles';
import { groupMissingByCategory } from '../data/asset-diagnostics';
import { sceneRenderScale } from '../dpr';



const UI_FONT = "'Press Start 2P', monospace";
const PACK_PREFIX = 'pack:';

export class BootScene extends Phaser.Scene {
  private statusText!: Phaser.GameObjects.Text;
  private hasTransitioned = false;
  private onConnected: (() => void) | null = null;
  private missingAssets: string[] = [];

  constructor() {
    super({ key: 'BootScene' });
  }

  preload(): void {
    setStartupStatus('Loading village assets...');
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => {
      // A broken optional pack only falls back to the bundled art.
      if (file.key.startsWith(PACK_PREFIX)) console.warn(`[art] optional pack file missing: ${file.src}`);
      else this.missingAssets.push(file.src);
    });

    for (const [key, path] of Object.entries(STATIC_IMAGES)) this.load.image(key, path);
    for (const role of PERSON_ROLES) {
      this.load.spritesheet(charTextureKey(role), charSheetPath(role), { frameWidth: FRAME_W, frameHeight: FRAME_H });
    }
    this.load.spritesheet(CRITTER_SHEET.key, CRITTER_SHEET.path, { frameWidth: CRITTER_SIZE, frameHeight: CRITTER_SIZE });
    this.load.spritesheet(AURA.key, AURA.path, { frameWidth: AURA.frameWidth, frameHeight: AURA.frameHeight });
    this.load.spritesheet(DOVE_SHEET.key, DOVE_SHEET.path, { frameWidth: DOVE_SHEET.frameWidth, frameHeight: DOVE_SHEET.frameHeight });
    this.load.spritesheet(SCARECROW_SHEET.key, SCARECROW_SHEET.path, { frameWidth: SCARECROW_SHEET.frameWidth, frameHeight: SCARECROW_SHEET.frameHeight });
    const pack = localArt();
    for (const sheet of new Set(Object.values(pack?.roles ?? {}).map((c) => c.sheet))) {
      this.load.image(PACK_PREFIX + sheet, `${LOCAL_DIR}/${encodeURIComponent(sheet)}`);
    }
  }

  /** Swap in the optional pack's characters, re-laid in the bundled sheet layout; any failure keeps the bundled art. */
  private applyLocalArt(): void {
    const pack = localArt();
    if (pack === null) return;
    const read = (key: string): Pixels | null => {
      if (!this.textures.exists(key)) return null;
      const img = this.textures.get(key).getSourceImage() as CanvasImageSource & { width: number; height: number };
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (ctx === null || img.width === 0 || img.height === 0) return null;
      ctx.drawImage(img, 0, 0);
      return { width: img.width, height: img.height, data: ctx.getImageData(0, 0, img.width, img.height).data };
    };
    const sheets = new Map<string, Pixels | null>();
    for (const [role, cell] of Object.entries(pack.roles) as [PersonRole, PackCell][]) {
      try {
        if (!sheets.has(cell.sheet)) sheets.set(cell.sheet, read(PACK_PREFIX + cell.sheet));
        const source = sheets.get(cell.sheet);
        const base = read(charTextureKey(role));
        if (source === null || source === undefined || base === null) continue;
        const sheet = buildRoleSheet(role, source, cell, pack, base);
        const canvas = document.createElement('canvas');
        canvas.width = sheet.width;
        canvas.height = sheet.height;
        const ctx = canvas.getContext('2d');
        if (ctx === null) continue;
        ctx.putImageData(new ImageData(sheet.data, sheet.width, sheet.height), 0, 0);
        this.textures.remove(charTextureKey(role));
        // addSpriteSheet takes any image source; its type only lists HTMLImageElement.
        this.textures.addSpriteSheet(charTextureKey(role), canvas as unknown as HTMLImageElement, { frameWidth: FRAME_W, frameHeight: FRAME_H });
        setAvatarUrl(role, canvas.toDataURL());
      } catch (error) {
        console.warn(`[art] keeping the bundled ${role}:`, error);
      }
    }
    for (const sheet of sheets.keys()) this.textures.remove(PACK_PREFIX + sheet);
  }

  create(): void {
    this.applyLocalArt();
    this.cameras.main.setBackgroundColor('#1a1a2e');

    // The canvas backing store is at physical pixels (see dpr.ts). Lay the
    // boot UI out in logical (CSS-pixel) coordinates and zoom the camera by
    // the render scale, so text keeps its apparent size on Retina displays.
    const ui = sceneRenderScale(this);
    const vw = this.scale.width / ui;
    const vh = this.scale.height / ui;
    this.cameras.main.setZoom(ui);
    this.cameras.main.centerOn(vw / 2, vh / 2);

    const cx = vw / 2;
    const cy = vh / 2;
    const hasMissing = this.missingAssets.length > 0;

    const title = addCrispText(this, cx, cy - 40, 'AGENT VILLAGE', {
      fontSize: '24px',
      color: '#c4a35a',
      fontFamily: UI_FONT,
    }).setOrigin(0.5);

    const statusY = title.y + (title.displayHeight * 0.5) + 30;

    if (hasMissing) {
      // Reveal the existing actionable error screen once it has been drawn.
      this.game.events.once(Phaser.Core.Events.POST_RENDER, dismissStartupLoader);
      const n = this.missingAssets.length;
      const grouped = groupMissingByCategory(this.missingAssets);

      const headline = `Bundled asset pack is missing ${n} file${n === 1 ? '' : 's'}.`;
      this.statusText = addCrispText(this, cx, statusY, headline, {
        fontSize: '12px',
        color: '#f0d89a',
        fontFamily: UI_FONT,
        align: 'center',
        wordWrap: { width: Math.min(vw * 0.8, 640) },
      }).setOrigin(0.5);

      // Per-category breakdown: characters or village.
      const summaryLines = grouped.categories
        .map((c) => `  - ${c.label}: ${c.count}`)
        .join('\n');
      const summary = addCrispText(this, cx, statusY + 28, summaryLines, {
        fontSize: '8px',
        color: '#e8c880',
        fontFamily: UI_FONT,
        align: 'left',
      }).setOrigin(0.5, 0);

      // Show a small sample of the actual paths so the user has something
      // concrete to paste into `git status` / `ls`. Cap the list to keep
      // the boot screen readable even when a whole directory is missing.
      const MAX_SAMPLES = 6;
      const samples = grouped.samples.slice(0, MAX_SAMPLES);
      const overflow = n - samples.length;
      const sampleLines =
        samples.map((p) => `  ${p}`).join('\n') +
        (overflow > 0 ? `\n  ...and ${overflow} more` : '');
      const sample = addCrispText(this, cx, summary.y + summary.displayHeight + 16, sampleLines, {
        fontSize: '8px',
        color: '#8ea0b4',
        fontFamily: UI_FONT,
        align: 'left',
        wordWrap: { width: Math.min(vw * 0.9, 780) },
      }).setOrigin(0.5, 0);

      const hintText =
        'Restore with:\n   git checkout -- client/public/assets/themes/\n' +
        'or re-clone the repository.';
      const hint = addCrispText(this, cx, sample.y + sample.displayHeight + 20, hintText, {
        fontSize: '8px',
        color: '#aabbcc',
        fontFamily: UI_FONT,
        align: 'center',
        wordWrap: { width: Math.min(vw * 0.9, 720) },
      }).setOrigin(0.5, 0);

      const primary = addCrispText(this, cx, hint.y + hint.displayHeight + 24, 'Reload page', {
          fontSize: '12px',
          color: '#1a1a2e',
          fontFamily: UI_FONT,
          backgroundColor: '#c4a35a',
          padding: { x: 18, y: 10 },
        })
        .setOrigin(0.5, 0)
        .setInteractive({ useHandCursor: true });
      primary.on('pointerdown', () => window.location.reload());
      primary.on('pointerover', () => primary.setStyle({ backgroundColor: '#e2c77a' }));
      primary.on('pointerout', () => primary.setStyle({ backgroundColor: '#c4a35a' }));
      return;
    }

    setStartupStatus('Connecting to server...');
    this.statusText = addCrispText(this, cx, statusY, 'Connecting to server...', {
      fontSize: '12px',
      color: '#888888',
      fontFamily: UI_FONT,
    }).setOrigin(0.5);

    this.onConnected = () => {
      if (this.hasTransitioned) return;
      this.hasTransitioned = true;
      try {
        setStartupStatus('Preparing your village...');
        this.statusText.setText('Connected! Entering village...');
        this.time.delayedCall(800, () => {
          this.scene.start('VillageScene');
        });
      } catch {
        // scene was destroyed before the transition could run
      }
    };
    eventBridge.on('ws:connected', this.onConnected);

    const cleanup = () => {
      if (this.onConnected !== null) {
        eventBridge.off('ws:connected', this.onConnected);
        this.onConnected = null;
      }
    };
    this.events.on('shutdown', cleanup);
    this.events.on('destroy', cleanup);
  }
}
