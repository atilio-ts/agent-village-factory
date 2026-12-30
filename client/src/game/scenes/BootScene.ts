import * as Phaser from 'phaser';
import { dismissStartupLoader, setStartupStatus } from '../startupLoader';
import { eventBridge } from '../EventBridge';
import { addCrispText } from '../text';
import {
  AURA, CRITTER_FRAME, CRITTER_SHEET, DOVE_SHEET, KING_SHEET, PROFESSIONS, SCARECROW_SHEET, STATIC_IMAGES, charSheetPath, charTextureKey, personFrame,
} from '../themes/village16';
import { FRONT_PIECES } from '../data/building-layout';
import { bodiesOf } from '../data/roles';
import { groupMissingByCategory } from '../data/asset-diagnostics';
import { sceneRenderScale } from '../dpr';

/** The top row of every cell is empty; skipping it keeps the feet of the cell above out of the smooth filter. */
function trimTopRow(texture: Phaser.Textures.Texture): void {
  for (const name of texture.getFrameNames()) {
    const frame = texture.get(name);
    const { cutX, cutY, width, height } = frame;
    frame.setSize(width, height - 1, cutX, cutY + 1);
    frame.setTrim(width, height, 0, 1, width, height - 1);
  }
}

const UI_FONT = "'Press Start 2P', monospace";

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
      this.missingAssets.push(file.src);
    });

    for (const [key, path] of Object.entries(STATIC_IMAGES)) this.load.image(key, path);
    for (const { id, path } of FRONT_PIECES) this.load.image(`front-${id}`, path);
    const sheet = (key: string, path: string, width: number, height: number) => {
      this.load.spritesheet(key, path, { frameWidth: width, frameHeight: height });
      this.load.once(`${Phaser.Loader.Events.FILE_KEY_COMPLETE}spritesheet-${key}`, () => trimTopRow(this.textures.get(key)));
    };
    for (const role of PROFESSIONS) {
      const { width, height } = personFrame(role);
      for (const body of bodiesOf(role)) sheet(charTextureKey({ role, body }), charSheetPath({ role, body }), width, height);
    }
    sheet(CRITTER_SHEET.key, CRITTER_SHEET.path, CRITTER_FRAME.width, CRITTER_FRAME.height);
    for (const s of [AURA, DOVE_SHEET, KING_SHEET, SCARECROW_SHEET]) sheet(s.key, s.path, s.frameWidth, s.frameHeight);
  }

  create(): void {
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

    const title = addCrispText(this, cx, cy - 40, 'AGENT VILLAGE', {
      fontSize: '24px',
      color: '#c4a35a',
      fontFamily: UI_FONT,
    }).setOrigin(0.5);

    const statusY = title.y + (title.displayHeight * 0.5) + 30;

    if (this.missingAssets.length > 0) {
      this.showMissingAssets(cx, statusY, vw);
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
      this.game.loop.resetDelta();
      this.game.loop.wake();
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

    // Nothing moves until the server answers, so the loop sleeps after drawing.
    const sleepUntilConnected = () => {
      if (!this.hasTransitioned) this.game.loop.sleep();
    };
    this.game.events.on(Phaser.Core.Events.POST_RENDER, sleepUntilConnected);
    // Resizing clears the canvas, so it needs another frame.
    const redraw = () => this.game.loop.wake();
    this.scale.on('resize', redraw);

    const cleanup = () => {
      this.game.events.off(Phaser.Core.Events.POST_RENDER, sleepUntilConnected);
      this.scale.off('resize', redraw);
      if (this.onConnected !== null) {
        eventBridge.off('ws:connected', this.onConnected);
        this.onConnected = null;
      }
    };
    this.events.on('shutdown', cleanup);
    this.events.on('destroy', cleanup);
  }

  /** What is missing, a few of the paths and how to restore them. */
  private showMissingAssets(cx: number, top: number, viewWidth: number): void {
    // Reveal the existing actionable error screen once it has been drawn.
    this.game.events.once(Phaser.Core.Events.POST_RENDER, dismissStartupLoader);
    const n = this.missingAssets.length;
    const grouped = groupMissingByCategory(this.missingAssets);

    const headline = `Bundled asset pack is missing ${n} file${n === 1 ? '' : 's'}.`;
    addCrispText(this, cx, top, headline, {
      fontSize: '12px',
      color: '#f0d89a',
      fontFamily: UI_FONT,
      align: 'center',
      wordWrap: { width: Math.min(viewWidth * 0.8, 640) },
    }).setOrigin(0.5);

    // Per-category breakdown: characters or village.
    const summaryLines = grouped.categories
      .map((c) => `  - ${c.label}: ${c.count}`)
      .join('\n');
    const summary = addCrispText(this, cx, top + 28, summaryLines, {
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
      wordWrap: { width: Math.min(viewWidth * 0.9, 780) },
    }).setOrigin(0.5, 0);

    const hintText =
      'Restore with:\n   git checkout -- client/public/assets/themes/\n' +
      'or re-clone the repository.';
    const hint = addCrispText(this, cx, sample.y + sample.displayHeight + 20, hintText, {
      fontSize: '8px',
      color: '#aabbcc',
      fontFamily: UI_FONT,
      align: 'center',
      wordWrap: { width: Math.min(viewWidth * 0.9, 720) },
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
  }
}
