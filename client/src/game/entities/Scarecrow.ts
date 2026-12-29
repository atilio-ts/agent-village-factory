import * as Phaser from 'phaser';
import { ACTION_FPS, SCARECROW_SHEET, SPRITE_SCALE, snapToPixels } from '../themes/village16';

const HIT_ANIM = 'scarecrow-hit';

/** A training dummy that only moves while at least one knight strikes it. */
export class Scarecrow {
  private sprite: Phaser.GameObjects.Sprite;
  private hitters = new Set<string>();

  constructor(scene: Phaser.Scene, x: number, y: number) {
    if (!scene.anims.exists(HIT_ANIM)) {
      scene.anims.create({
        key: HIT_ANIM,
        frames: scene.anims.generateFrameNumbers(SCARECROW_SHEET.key, { start: 0, end: SCARECROW_SHEET.frames - 1 }),
        // The struck frame lines up with the thrust of the knight's swing.
        frameRate: ACTION_FPS['slash-right'],
        repeat: -1,
      });
    }
    // Just behind a knight standing on the same row, so the blade shows over the dummy.
    this.sprite = snapToPixels(scene.add.sprite(x, y, SCARECROW_SHEET.key, 0)).setOrigin(0.5, 1).setScale(SPRITE_SCALE).setDepth(y - 0.5);
  }

  get isShaking(): boolean {
    return this.sprite.anims.isPlaying;
  }

  hit(heroId: string, striking: boolean): void {
    if (striking) this.hitters.add(heroId);
    else this.hitters.delete(heroId);
    if (this.hitters.size > 0) {
      if (!this.sprite.anims.isPlaying) this.sprite.play(HIT_ANIM);
    } else if (this.sprite.anims.isPlaying) {
      this.sprite.stop();
      this.sprite.setFrame(0);
    }
  }

  destroy(): void {
    this.sprite.destroy();
  }
}
