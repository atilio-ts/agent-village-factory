import * as Phaser from 'phaser';
import {
  CONTEXT_LEVEL_COLOR, contextLevel, contextPct,
  type AgentActivity, type AgentState, type ContextUsage,
} from '../../types/agent';
import { findRoadPath, type Point } from '../data/road-network';
import { actionFor, facesAway, isWorker, lookKey, type HeroLook } from '../data/roles';
import {
  ACTION_CELLS, ACTION_FPS, ACTION_STEPS, AURA, CRITTER_FRAME, CRITTER_HEIGHT, CRITTER_SHEET, DIRECTIONS, PERSON_HEIGHT, SPRITE_SCALE, STAND_FRAME, STRIP_FRAMES, WALK_CELL,
  charFrame, charTextureKey, critterFrame, personFrame, personScale, pixelSize, snapToPixels, type ActionAnim, type Cell, type Direction,
} from '../themes/village16';
import type { Scarecrow } from './Scarecrow';

/** A knight on a training spot: the scarecrow it strikes and the side it faces. */
export interface TrainingSpot { scarecrow: Pick<Scarecrow, 'hit'>; face: 'right' | 'left' }

/** World pixels per second (about three tiles). */
const MOVE_SPEED = 45;
const WALK_FPS = 8;
const ERROR_WINDOW_MS = 90 * 1000;
const CONTEXT_BAR_W = 22;
const CONTEXT_BAR_H = 2;
/** Gap between the top of the head and the icons above it. */
const HEAD_GAP = 3;
/** The ring around the feet, in sheet pixels. */
const RING = { person: { width: 48, height: 16 }, critter: { width: 42, height: 14 } } as const;
const FEET_GAP = 2;
/** How far in front of the smith's feet the anvil stands, so the hammer lands on it and it hides his legs. */
const ANVIL_DY = 30 * SPRITE_SCALE;
/** How far below the feet the glow's ring reaches. */
const AURA_DY = 8 * SPRITE_SCALE;
/** The part of a frame that takes the pointer: the body, not the room left for tools. In sheet pixels. */
const HIT = { width: 40, height: 72 } as const;
interface Box { x: number; y: number; width: number; height: number }
/** Heroes leaving the tavern together come out one after another, so they never look like one. */
export const TAVERN_EXIT_STAGGER_MS = 400;

function hexToNumber(hex: string): number {
  return Number.parseInt(hex.replace('#', ''), 16);
}

/** Register the walk and action animations of one look the first time it is used. */
function ensureAnims(scene: Phaser.Scene, look: HeroLook): void {
  const base = lookKey(look);
  if (scene.anims.exists(`${base}-walk-down`)) return;
  if (look.kind === 'critter') {
    for (const dir of DIRECTIONS) {
      const frames = scene.anims.generateFrameNumbers(CRITTER_SHEET.key, {
        start: critterFrame(look.critter, dir), end: critterFrame(look.critter, dir, STRIP_FRAMES - 1),
      });
      scene.anims.create({ key: `${base}-walk-${dir}`, frames, frameRate: WALK_FPS, repeat: -1 });
    }
    return;
  }
  const key = charTextureKey(look);
  const strip = (name: string, cell: Cell, frameRate: number, steps: readonly number[] = [...Array(STRIP_FRAMES).keys()]) => {
    const frames = scene.anims.generateFrameNumbers(key, { frames: steps.map((step) => charFrame(look, cell, step)) });
    scene.anims.create({ key: `${base}-${name}`, frames, frameRate, repeat: -1 });
  };
  for (const [dir, cell] of Object.entries(WALK_CELL)) strip(`walk-${dir}`, cell, WALK_FPS);
  for (const [action, cell] of Object.entries(ACTION_CELLS[look.role]) as [ActionAnim, Cell][]) {
    strip(`act-${action}`, cell, ACTION_FPS[action], ACTION_STEPS[action]);
  }
}

export class HeroSprite {
  readonly id: string;
  readonly look: HeroLook;
  private scene: Phaser.Scene;
  private sprite: Phaser.GameObjects.Sprite;
  private marker: Phaser.GameObjects.Image | null = null;
  private anvil: Phaser.GameObjects.Image | null = null;
  private training: TrainingSpot | null = null;
  private aura: Phaser.GameObjects.Sprite | null = null;
  private selection: Phaser.GameObjects.Ellipse | null = null;
  private contextTrack: Phaser.GameObjects.Rectangle | null = null;
  private contextFill: Phaser.GameObjects.Rectangle | null = null;
  private contextValue: ContextUsage | undefined;
  private contextBarsEnabled = true;
  private skillActive = false;
  private _x: number;
  private _y: number;
  private moveTween: Phaser.Tweens.Tween | null = null;
  private isActive = false;
  private isWaiting = false;
  private needsPermission = false;
  private turnEnded = false;
  private isErrorRecent = false;
  private errorTimer: Phaser.Time.TimerEvent | null = null;
  /** Heading into a building: hide at the end of the walk. */
  private inside = false;
  private hidden = false;
  /** Out of the tavern but still hidden until its walk starts. */
  private leaving = false;
  /** When a leaving hero may come out (ms since epoch); 0 when not set. */
  private exitAt = 0;
  currentActivity: AgentActivity = 'idle';

  constructor(scene: Phaser.Scene, id: string, look: HeroLook, x: number, y: number) {
    this.scene = scene;
    this.id = id;
    this.look = look;
    this._x = x;
    this._y = y;
    ensureAnims(scene, look);
    this.sprite = look.kind === 'critter'
      ? scene.add.sprite(x, y, CRITTER_SHEET.key, critterFrame(look.critter))
      : scene.add.sprite(x, y, charTextureKey(look), charFrame(look, WALK_CELL.down, STAND_FRAME));
    // Feet on (x, y), so slots, doors and depth sorting all use the ground point.
    this.sprite.setOrigin(0.5, 1).setScale(this.scale);
    snapToPixels(this.sprite, this.scale).setData('isHero', true);
    this.updateDepth();
  }

  get x(): number { return this._x; }
  get y(): number { return this._y; }

  private get scale(): number {
    return this.look.kind === 'critter' ? SPRITE_SCALE : personScale(this.look.role);
  }

  private get headY(): number {
    const height = this.look.kind === 'critter' ? CRITTER_HEIGHT : PERSON_HEIGHT[this.look.role][this.look.body];
    return this._y - height * this.scale;
  }

  /** The scene sleeps the loop when no hero is busy; a still thinking session does not count. */
  get isBusy(): boolean {
    return this.moveTween !== null
      || this.sprite.anims.isPlaying
      || this.aura?.anims.isPlaying === true
      || (this.errorTimer !== null && !this.hidden);
  }

  setInteractiveForSelection(onClick: () => void, onHover: (over: boolean) => void): void {
    if (!this.sprite.input || !this.sprite.input.enabled) {
      const { width, height } = this.look.kind === 'critter' ? CRITTER_FRAME : personFrame(this.look.role);
      const pixel = this.look.kind === 'critter' ? 1 : pixelSize(this.look.role);
      const w = Math.min(HIT.width / pixel, width);
      const h = Math.min(HIT.height / pixel, height);
      this.sprite.setInteractive({
        hitArea: { x: (width - w) / 2, y: height - h, width: w, height: h },
        hitAreaCallback: (r: Box, x: number, y: number) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height,
        useHandCursor: true,
      });
    }
    this.sprite.on('pointerdown', onClick);
    this.sprite.on('pointerover', () => onHover(true));
    this.sprite.on('pointerout', () => onHover(false));
  }

  /** World point just above the head, where the tooltip hangs. */
  get tooltipY(): number {
    return this.headY - 16;
  }

  /** A static ring at the feet; nothing pulses, so it never keeps the loop awake. */
  setSelected(selected: boolean): void {
    this.selection?.destroy();
    this.selection = null;
    if (selected) {
      const ring = RING[this.look.kind];
      this.selection = this.scene.add.ellipse(this._x, this._y - FEET_GAP, ring.width * SPRITE_SCALE, ring.height * SPRITE_SCALE).setStrokeStyle(1, 0xffffff, 0.9);
      this.layoutAll();
    }
  }

  /** Rest inside (the tavern): the hero vanishes once it reaches the door and comes back out when it leaves. */
  setInside(inside: boolean, alreadyThere = false): void {
    this.inside = inside;
    // Called back in before its delayed walk out started: drop that walk, it is still at the door.
    if (inside && this.leaving) {
      this.moveTween?.stop();
      this.moveTween = null;
      this.exitAt = 0;
      this.refreshPose();
    }
    this.leaving = !inside && this.hidden;
    if (inside && alreadyThere && !this.hidden) this.setHidden(true);
  }

  get isHidden(): boolean {
    return this.hidden;
  }

  private setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (hidden) this.sprite.disableInteractive();
    else if (this.sprite.input) this.sprite.setInteractive();
    this.layoutAll();
  }

  setActivity(activity: AgentActivity): void {
    this.currentActivity = activity;
    this.refreshPose();
  }

  setStatus(status: AgentState['status']): void {
    this.isActive = status === 'active';
    this.isWaiting = status === 'waiting';
    this.refreshMarker();
    this.refreshPose();
    this.refreshAura();
  }

  /** A worker whose turn ended stops working even while the server still reports it active. */
  setBusy(busy: boolean | undefined): void {
    const ended = busy === false && this.look.kind === 'person' && isWorker(this.look);
    if (ended === this.turnEnded) return;
    this.turnEnded = ended;
    this.refreshPose();
  }

  /** Waiting on a permission prompt: stays in place, stops working and shows the yellow bubble. */
  setPermission(pending: boolean): void {
    if (pending === this.needsPermission) return;
    this.needsPermission = pending;
    this.refreshMarker();
    this.refreshPose();
  }

  /** Recent-error marker; clears itself ERROR_WINDOW_MS after the given timestamp. */
  setErrorTimestamp(ts: number | undefined): void {
    this.errorTimer?.remove();
    this.errorTimer = null;
    const age = ts === undefined ? Infinity : Date.now() - ts;
    this.isErrorRecent = age < ERROR_WINDOW_MS;
    if (this.isErrorRecent) {
      this.errorTimer = this.scene.time.delayedCall(ERROR_WINDOW_MS - age, () => {
        this.isErrorRecent = false;
        this.errorTimer = null;
        this.refreshMarker();
      });
    }
    this.refreshMarker();
  }

  private refreshMarker(): void {
    const key = this.isErrorRecent ? 'error'
      : this.isWaiting ? 'quest'
      : this.isActive && this.needsPermission ? 'permission'
      : null;
    if (key === null) {
      this.marker?.destroy();
      this.marker = null;
      return;
    }
    if (this.marker === null) this.marker = snapToPixels(this.scene.add.image(0, 0, key)).setOrigin(0.5, 1).setScale(SPRITE_SCALE);
    else this.marker.setTexture(key);
    this.layoutAll();
  }

  /** The spot the hero walks to; a knight strikes a scarecrow only from a training spot. */
  setTraining(training: TrainingSpot | null): void {
    if (training?.scarecrow === this.training?.scarecrow && training?.face === this.training?.face) return;
    this.training?.scarecrow.hit(this.id, false);
    this.training = training;
    this.refreshPose();
  }

  /** Action frames in front of the building while working; standing still otherwise. */
  private refreshPose(): void {
    if (this.moveTween !== null) return;
    let action = this.isActive && !this.needsPermission && !this.turnEnded ? actionFor(this.look, this.currentActivity) : null;
    // Knights past the last free scarecrow wait in line.
    if (action === 'slash' && this.training === null) action = null;
    if (action !== null) {
      const anim = action === 'slash' ? `slash-${this.training!.face}` : action;
      this.sprite.play(`${lookKey(this.look)}-act-${anim}`, true);
    } else {
      this.sprite.stop();
      this.setStandingFrame();
    }
    this.refreshAnvil(action === 'hammer');
    this.training?.scarecrow.hit(this.id, action === 'slash');
  }

  private setStandingFrame(): void {
    if (this.look.kind === 'critter') {
      this.sprite.setFrame(critterFrame(this.look.critter));
      return;
    }
    const away = this.isActive && !this.needsPermission && !this.turnEnded && facesAway(this.look, this.currentActivity);
    this.sprite.setFrame(charFrame(this.look, away ? WALK_CELL.up : WALK_CELL.down, STAND_FRAME));
  }

  private refreshAnvil(show: boolean): void {
    if (!show) {
      this.anvil?.destroy();
      this.anvil = null;
      return;
    }
    if (this.anvil === null) {
      this.anvil = snapToPixels(this.scene.add.image(0, 0, 'anvil')).setOrigin(0.5, 1).setScale(SPRITE_SCALE);
      this.layoutAll();
    }
  }

  setActiveSkill(name: string | undefined): void {
    this.skillActive = name !== undefined && name.length > 0 && this.look.kind === 'person';
    this.refreshAura();
  }

  /** Soft glow while a skill applies; it only flickers when the agent works. */
  private refreshAura(): void {
    if (!this.skillActive) {
      this.aura?.destroy();
      this.aura = null;
      return;
    }
    if (this.aura === null) {
      this.aura = snapToPixels(this.scene.add.sprite(0, 0, AURA.key, 0)).setOrigin(0.5, 1).setScale(SPRITE_SCALE);
      if (!this.scene.anims.exists('aura-glow')) {
        this.scene.anims.create({
          key: 'aura-glow',
          frames: this.scene.anims.generateFrameNumbers(AURA.key, { frames: [0, 1] }),
          frameRate: 2,
          repeat: -1,
        });
      }
      this.layoutAll();
    }
    if (this.isActive) this.aura.play('aura-glow', true);
    else this.aura.stop().setFrame(1);
  }

  /** Life-style bar without numbers, only for villagers, never critters. */
  setContext(context: ContextUsage | undefined): void {
    this.contextValue = context;
    this.refreshContextBar();
  }

  setContextBarVisible(visible: boolean): void {
    this.contextBarsEnabled = visible;
    this.refreshContextBar();
  }

  private refreshContextBar(): void {
    const pct = this.contextBarsEnabled && this.look.kind === 'person' ? contextPct(this.contextValue) : null;
    if (pct === null) {
      this.contextTrack?.destroy();
      this.contextFill?.destroy();
      this.contextTrack = null;
      this.contextFill = null;
      return;
    }
    const color = hexToNumber(CONTEXT_LEVEL_COLOR[contextLevel(pct)]);
    if (this.contextTrack === null || this.contextFill === null) {
      this.contextTrack = this.scene.add.rectangle(0, 0, CONTEXT_BAR_W + 2, CONTEXT_BAR_H + 2, 0x000000, 0.7).setOrigin(0.5, 1);
      this.contextFill = this.scene.add.rectangle(0, 0, 1, CONTEXT_BAR_H, color).setOrigin(0, 1);
    }
    const fill = Math.max(1, Math.round((CONTEXT_BAR_W * Math.min(pct, 100)) / 100));
    this.contextFill.setSize(fill, CONTEXT_BAR_H).setFillStyle(color);
    this.layoutAll();
  }

  private layoutAll(): void {
    const head = this.headY;
    const visible = !this.hidden;
    for (const part of [this.sprite, this.marker, this.anvil, this.aura, this.selection, this.contextTrack, this.contextFill]) {
      part?.setVisible(visible);
    }
    this.sprite.setPosition(this._x, this._y);
    this.selection?.setPosition(this._x, this._y - FEET_GAP);
    this.aura?.setPosition(this._x, this._y + AURA_DY);
    this.anvil?.setPosition(this._x, this._y + ANVIL_DY);
    let top = head;
    if (this.contextTrack !== null && this.contextFill !== null) {
      this.contextTrack.setPosition(this._x, head - 1);
      this.contextFill.setPosition(this._x - CONTEXT_BAR_W / 2, head - 2);
      top = head - CONTEXT_BAR_H - 2;
    }
    this.marker?.setPosition(this._x, top - HEAD_GAP + 2);
    this.updateDepth();
  }

  /** Y-sort on the feet; overlays sit just above the hero they belong to. */
  private updateDepth(): void {
    const d = this._y;
    this.selection?.setDepth(d - 0.2);
    this.aura?.setDepth(d - 0.1);
    this.sprite.setDepth(d);
    this.anvil?.setDepth(d + 0.1);
    this.contextTrack?.setDepth(d + 0.2);
    this.contextFill?.setDepth(d + 0.3);
    this.marker?.setDepth(d + 0.4);
  }

  /** Stand on the spot at once, for heroes already there when the village loads. */
  placeAt(x: number, y: number): void {
    this.moveTween?.stop();
    this.moveTween = null;
    this._x = x;
    this._y = y;
    this.layoutAll();
    this.refreshPose();
  }

  moveTo(targetX: number, targetY: number, activity: AgentActivity, delayMs = 0): void {
    this.currentActivity = activity;
    if (this.leaving) {
      // A later reshuffle must not cut short the turn this hero waits to come out.
      this.exitAt = Math.max(this.exitAt, Date.now() + delayMs);
      delayMs = Math.max(0, this.exitAt - Date.now());
    }
    this.moveTween?.stop();
    this.moveTween = null;
    const path = findRoadPath({ x: this._x, y: this._y }, { x: targetX, y: targetY });
    if (path.length > 1) path.shift();
    this.moveAlongPath(path, delayMs);
  }

  private comeOut(): void {
    if (!this.leaving) return;
    this.leaving = false;
    this.exitAt = 0;
    this.setHidden(false);
  }

  private moveAlongPath(path: Point[], delayMs = 0): void {
    const next = path[0];
    if (next === undefined) {
      if (this.leaving && delayMs > 0) {
        // Already on its spot: it still waits its turn to come out.
        this.moveTween = this.scene.tweens.add({
          targets: { t: 0 },
          t: 1,
          duration: 1,
          delay: delayMs,
          onStart: () => this.comeOut(),
          onComplete: () => {
            this.moveTween = null;
            this.moveAlongPath([]);
          },
        });
        return;
      }
      this.comeOut();
      this.refreshPose();
      if (this.inside && !this.hidden) this.setHidden(true);
      return;
    }
    const remaining = path.slice(1);
    const dx = next.x - this._x;
    const dy = next.y - this._y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance < 2) {
      this._x = next.x;
      this._y = next.y;
      this.layoutAll();
      this.moveAlongPath(remaining, delayMs);
      return;
    }
    const dir: Direction = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    this.refreshAnvil(false);
    this.training?.scarecrow.hit(this.id, false);
    this.sprite.play(`${lookKey(this.look)}-walk-${dir}`, true);
    this.moveTween = this.scene.tweens.add({
      targets: { x: this._x, y: this._y },
      x: next.x,
      y: next.y,
      duration: (distance / MOVE_SPEED) * 1000,
      delay: delayMs,
      ease: 'Linear',
      onStart: () => this.comeOut(),
      onUpdate: (_tween, target: { x: number; y: number }) => {
        this._x = target.x;
        this._y = target.y;
        this.layoutAll();
      },
      onComplete: () => {
        this._x = next.x;
        this._y = next.y;
        this.moveTween = null;
        this.layoutAll();
        this.moveAlongPath(remaining);
      },
    });
  }

  destroy(): void {
    this.training?.scarecrow.hit(this.id, false);
    this.moveTween?.stop();
    this.errorTimer?.remove();
    this.sprite.destroy();
    this.marker?.destroy();
    this.anvil?.destroy();
    this.aura?.destroy();
    this.selection?.destroy();
    this.contextTrack?.destroy();
    this.contextFill?.destroy();
  }
}
