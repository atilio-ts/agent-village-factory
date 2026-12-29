import * as Phaser from 'phaser';
import { dismissStartupLoader } from '../startupLoader';
import { eventBridge } from '../EventBridge';
import { HeroSprite, TAVERN_EXIT_STAGGER_MS } from '../entities/HeroSprite';
import { Scarecrow } from '../entities/Scarecrow';
import { freeSpot, promoteWaiting, spotPlacement, takeSpot, waitsInside, type Spots } from '../data/slots';
import {
  FRONT_PIECES, KING_SPOT, MAP_DENSITY, SCARECROWS, TRAINING_SPOTS, VIEW, VILLAGE_GATE, WORLD_WIDTH, WORLD_HEIGHT,
  getBuildingDoor, getBuildingSlots, trainingAt, type BuildingId,
} from '../data/building-layout';
import type { AgentState } from '../../types/agent';
import { worldToViewport, type CanvasBox, type TooltipAnchor } from '../tooltipAnchor';
import { destinationFor, hideAt, lookForAgent, lookKey } from '../data/roles';
import { DOVE_SHEET, KING_SHEET, NATIVE_ZOOM, SPRITE_SCALE, snapToPixels } from '../themes/village16';
import { dovesToLaunch } from '../doves';
import { fitZoom, startZoom, zoomAroundPointer } from '../cameraZoom';
import { sceneRenderScale } from '../dpr';

const DOVE_FLIGHT_MS = 3200;
const DOVE_FPS = 8;
/** Room between the post office's door and the dove that leaves it, in world pixels. */
const DOVE_CLEARANCE = 24;

export class VillageScene extends Phaser.Scene {
  private heroes = new Map<string, HeroSprite>();
  private scarecrows: Scarecrow[] = [];
  /** External call count last seen per agent, and the agents whose dove is still in the air. */
  private externalCalls = new Map<string, number>();
  private doves = new Map<string, Phaser.GameObjects.Sprite>();
  private onAgentsUpdated: ((agents: unknown) => void) | null = null;
  private onCameraFollow: ((agentId: unknown) => void) | null = null;
  private onCameraReset: (() => void) | null = null;
  private onSelectionChanged: ((agentId: unknown) => void) | null = null;
  private onBackgroundPointerUp: ((pointer: Phaser.Input.Pointer, hits: Phaser.GameObjects.GameObject[]) => void) | null = null;

  /** Hero id per spot of each building; a hole is a spot freed by a hero that left. */
  private buildingSlots = new Map<BuildingId, Spots>();

  /** Tracks which building each hero is currently assigned to. */
  private heroBuildingMap = new Map<string, BuildingId>();

  /** Latest agent state per id — child counts and parent lookups read from here. */
  private agentsById = new Map<string, AgentState>();
  private selectedId: string | null = null;
  private hoverId: string | null = null;
  /** Last tooltip anchor sent to React, so a still frame sends nothing. */
  private tooltipKey = '';
  /** Canvas position in the page, re-read only when the window resizes or scrolls. */
  private canvasBox: CanvasBox | null = null;
  /** Re-runs the visibility filter when the next resting agent is due to leave the scene. */
  private expiryTimer: ReturnType<typeof setTimeout> | null = null;
  private showContextBars = true;
  private onSettingsUpdated: ((settings: unknown) => void) | null = null;

  private heroSpawn: { x: number; y: number } = { x: VILLAGE_GATE.x, y: VILLAGE_GATE.y };

  /** True after the first full frame of the village; the loop may sleep from then on. */
  private villageReady = false;
  /** Agents in the first snapshot already were somewhere: they start on their spot instead of walking in. */
  private placedFirstAgents = false;
  private framesBeforeSleep = 0;

  constructor() {
    super({ key: 'VillageScene' });
  }

  create(): void {
    // Forest green, for the windows so wide or tall that the woods around the village do not fill them.
    this.cameras.main.setBackgroundColor('#36a354');
    const mapImage = (key: string, left: number, top: number, depth: number) => {
      snapToPixels(this.add.image(left / MAP_DENSITY, top / MAP_DENSITY, key)).setOrigin(0, 0).setScale(1 / MAP_DENSITY).setDepth(depth);
    };
    mapImage('village', 0, 0, -1);
    for (const piece of FRONT_PIECES) mapImage(`front-${piece.id}`, piece.left, piece.top, piece.depth);
    // The king never keeps the loop awake: his idle freezes while the village sleeps.
    if (!this.anims.exists('king-idle')) {
      this.anims.create({
        key: 'king-idle',
        frames: this.anims.generateFrameNumbers(KING_SHEET.key, { start: 0, end: KING_SHEET.frames - 1 }),
        frameRate: KING_SHEET.fps,
        repeat: -1,
      });
    }
    snapToPixels(this.add.sprite(KING_SPOT.x, KING_SPOT.y, KING_SHEET.key, 0))
      .setOrigin(0.5, 1).setScale(SPRITE_SCALE).setDepth(KING_SPOT.y).play('king-idle');
    this.scarecrows = SCARECROWS.map((s) => new Scarecrow(this, s.x, s.y));
    this.revealWhenRendered();

    // Set world bounds and fit the village into the viewport, then center the
    // map inside it. Anchoring on the world center (rather than a hardcoded
    // point near the gate) keeps the map visually centred regardless of the
    // fitted zoom level.
    this.resetView();

    // Re-fit when the browser/window resizes. Re-centering on bounds after
    // the zoom change keeps the map anchored in the middle of the new
    // viewport instead of drifting to the top-left.
    this.scale.on('resize', (gameSize: Phaser.Structs.Size) => {
      this.wakeLoop();
      this.canvasBox = null;
      this.cameras.main.setViewport(0, 0, gameSize.width, gameSize.height);
      this.resetView();
    });

    // Drag to pan (mouse + touch, with threshold to avoid interfering with building clicks)
    let dragStartX = 0;
    let dragStartY = 0;
    let isDragging = false;
    let pinchStartDist = 0;
    let pinchStartZoom = 0;
    // A two-finger zoom is not a click, even after the second finger lifts.
    let pinched = false;

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      dragStartX = pointer.x;
      dragStartY = pointer.y;
      isDragging = false;
      if (!(this.input.pointer1.isDown && this.input.pointer2.isDown)) pinched = false;
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.isDown) return;
      // Skip if two fingers are touching (pinch gesture)
      if (this.input.pointer1.isDown && this.input.pointer2.isDown) return;

      const dx = pointer.x - dragStartX;
      const dy = pointer.y - dragStartY;
      if (!isDragging && Math.abs(dx) + Math.abs(dy) > 8) {
        isDragging = true;
      }
      if (isDragging) {
        const cam = this.cameras.main;
        cam.scrollX -= (pointer.x - pointer.prevPosition.x) / cam.zoom;
        cam.scrollY -= (pointer.y - pointer.prevPosition.y) / cam.zoom;
      }
    });

    // Mouse wheel to zoom — anchored on the pointer. We capture the world
    // point under the cursor before changing zoom and then shift scroll so
    // that same world point lines up under the cursor afterwards; without
    // this the camera zooms around its current center, which feels like the
    // map is locked to the top-left corner while the viewport scales.
    this.input.on('wheel', (pointer: Phaser.Input.Pointer, _gameObjects: unknown[], _deltaX: number, deltaY: number) => {
      const cam = this.cameras.main;
      const newZoom = Phaser.Math.Clamp(cam.zoom - deltaY * 0.001 * sceneRenderScale(this), this.minZoom(), this.maxZoom());
      zoomAroundPointer(cam, pointer.x, pointer.y, newZoom);
      this.updateBounds();
    });

    // Pinch to zoom (touch) — anchored on the midpoint between the two
    // pointers, same rationale as the wheel handler.
    this.input.addPointer(1); // enable second pointer for multi-touch
    this.events.on('update', () => {
      const p1 = this.input.pointer1;
      const p2 = this.input.pointer2;
      if (p1.isDown && p2.isDown) {
        const dist = Phaser.Math.Distance.Between(p1.x, p1.y, p2.x, p2.y);
        if (pinchStartDist === 0) {
          pinchStartDist = dist;
          pinched = true;
          pinchStartZoom = this.cameras.main.zoom;
        } else {
          const scale = dist / pinchStartDist;
          const newZoom = Phaser.Math.Clamp(pinchStartZoom * scale, this.minZoom(), this.maxZoom());
          const mx = (p1.x + p2.x) / 2;
          const my = (p1.y + p2.y) / 2;
          zoomAroundPointer(this.cameras.main, mx, my, newZoom);
          this.updateBounds();
        }
      } else {
        pinchStartDist = 0;
      }
    });

    this.sleepWhenIdle();
    const onRenderTooltip = () => this.emitTooltipAnchor();
    // The canvas can move without resizing; drop the cached box and redraw so a pinned tooltip follows.
    const onPageMoved = () => {
      this.canvasBox = null;
      this.wakeLoop();
    };
    this.game.events.on(Phaser.Core.Events.POST_RENDER, onRenderTooltip);
    window.addEventListener('resize', onPageMoved);
    window.addEventListener('scroll', onPageMoved, true);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(Phaser.Core.Events.POST_RENDER, onRenderTooltip);
      window.removeEventListener('resize', onPageMoved);
      window.removeEventListener('scroll', onPageMoved, true);
      this.hoverId = null;
      this.tooltipKey = '';
      this.canvasBox = null;
      eventBridge.emit('tooltip:anchor', null);
    });

    // Display preferences (context bars) pushed by React.
    this.onSettingsUpdated = (settings: unknown) => {
      this.wakeLoop();
      try { if (!this.sys.isActive()) return; } catch { return; }
      if (typeof settings !== 'object' || settings === null) return;
      const s = settings as { showContextBars?: unknown };
      this.showContextBars = s.showContextBars !== false;
      for (const hero of this.heroes.values()) hero.setContextBarVisible(this.showContextBars);
    };
    eventBridge.on('settings:updated', this.onSettingsUpdated);

    // Listen for agent updates from React
    this.onAgentsUpdated = (agents: unknown) => {
      this.wakeLoop();
      try { if (!this.sys.isActive()) return; } catch { return; }
      this.handleAgentUpdate(agents as AgentState[]);
    };
    eventBridge.on('agents:updated', this.onAgentsUpdated);

    // Pan the camera to a hero when an agent is selected from the UI.
    this.onCameraFollow = (agentId: unknown) => {
      this.wakeLoop();
      if (typeof agentId !== 'string') return;
      try { if (!this.sys.isActive()) return; } catch { return; }
      const hero = this.heroes.get(agentId);
      if (hero === undefined) return;
      this.cameras.main.pan(hero.x, hero.y, 600, 'Sine.easeInOut');
    };
    eventBridge.on('camera:follow', this.onCameraFollow);

    this.onCameraReset = () => {
      this.wakeLoop();
      try { if (!this.sys.isActive()) return; } catch { return; }
      this.resetView();
    };
    eventBridge.on('camera:reset', this.onCameraReset);

    // Apply outline/tint to the selected hero whenever selection changes.
    this.onSelectionChanged = (agentId: unknown) => {
      this.wakeLoop();
      this.selectedId = typeof agentId === 'string' ? agentId : null;
      for (const [id, hero] of this.heroes) {
        hero.setSelected(id === this.selectedId);
      }
    };
    eventBridge.on('selection:changed', this.onSelectionChanged);

    // Click on empty map (no interactive object hit) → deselect; dragging the map keeps the selection.
    this.onBackgroundPointerUp = (_p, hits) => {
      if (hits.length === 0 && !isDragging && !pinched) {
        eventBridge.emit('hero:clicked', null);
      }
    };
    this.input.on('pointerup', this.onBackgroundPointerUp);

    const cleanup = () => {
      if (this.onAgentsUpdated !== null) {
        eventBridge.off('agents:updated', this.onAgentsUpdated);
        this.onAgentsUpdated = null;
      }
      if (this.onCameraFollow !== null) {
        eventBridge.off('camera:follow', this.onCameraFollow);
        this.onCameraFollow = null;
      }
      if (this.onCameraReset !== null) {
        eventBridge.off('camera:reset', this.onCameraReset);
        this.onCameraReset = null;
      }
      if (this.onSelectionChanged !== null) {
        eventBridge.off('selection:changed', this.onSelectionChanged);
        this.onSelectionChanged = null;
      }
      if (this.onBackgroundPointerUp !== null) {
        this.input.off('pointerup', this.onBackgroundPointerUp);
        this.onBackgroundPointerUp = null;
      }
      if (this.onSettingsUpdated !== null) {
        eventBridge.off('settings:updated', this.onSettingsUpdated);
        this.onSettingsUpdated = null;
      }
      this.agentsById.clear();
      if (this.expiryTimer !== null) clearTimeout(this.expiryTimer);
      this.expiryTimer = null;
      for (const hero of this.heroes.values()) {
        hero.destroy();
      }
      this.heroes.clear();
      for (const scarecrow of this.scarecrows) scarecrow.destroy();
      this.scarecrows = [];
      for (const dove of this.doves.values()) dove.destroy();
      this.doves.clear();
      this.externalCalls.clear();
      this.placedFirstAgents = false;
      this.buildingSlots.clear();
      this.heroBuildingMap.clear();
    };
    this.events.on('shutdown', cleanup);
    this.events.on('destroy', cleanup);
  }

  private revealWhenRendered(): void {
    // Keep the startup loader over the canvas until the village's first frame is drawn.
    const onRendered = () => {
      this.villageReady = true;
      dismissStartupLoader();
      eventBridge.emit('village:ready');
    };
    this.game.events.once(Phaser.Core.Events.POST_RENDER, onRendered);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(Phaser.Core.Events.POST_RENDER, onRendered);
    });
  }

  /** Stop the game loop after a frame in which nothing works, walks or is dragged; wakeLoop restarts it. */
  private sleepWhenIdle(): void {
    const canvas = this.game.canvas;
    const wake = () => this.wakeLoop();
    for (const type of ['pointerdown', 'pointermove', 'wheel'] as const) {
      canvas.addEventListener(type, wake, { passive: true });
    }
    const onPostRender = () => {
      if (!this.villageReady) return;
      if (this.framesBeforeSleep > 0) {
        this.framesBeforeSleep--;
        return;
      }
      const busy = this.input.activePointer.isDown
        || this.cameras.main.panEffect.isRunning
        || this.doves.size > 0
        || [...this.heroes.values()].some((hero) => hero.isBusy);
      if (!busy) this.game.loop.sleep();
    };
    this.game.events.on(Phaser.Core.Events.POST_RENDER, onPostRender);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(Phaser.Core.Events.POST_RENDER, onPostRender);
      for (const type of ['pointerdown', 'pointermove', 'wheel'] as const) {
        canvas.removeEventListener(type, wake);
      }
    });
  }

  private wakeLoop(): void {
    // Callers wake before applying their change, so draw a couple of frames after it.
    this.framesBeforeSleep = 2;
    const loop = this.game.loop;
    if (loop.running) return;
    // Without the reset the first step after a long sleep gets a huge delta.
    loop.resetDelta();
    loop.wake();
  }

  /** Back to the opening view, dropping a pan still on its way to a hero. */
  private resetView(): void {
    this.cameras.main.panEffect.reset();
    this.fitCamera();
    this.cameras.main.centerToBounds();
  }

  /** Show the whole village, or on a tall phone screen the woods filling its height. */
  private fitCamera(): void {
    this.cameras.main.setZoom(startZoom(this.cameras.main, VIEW, { width: WORLD_WIDTH, height: WORLD_HEIGHT }, NATIVE_ZOOM));
    this.updateBounds();
  }

  /** Pad the bounds while the map is smaller than the window, so it stays centred instead of stuck to a corner. */
  private updateBounds(): void {
    const cam = this.cameras.main;
    const padX = Math.max(0, (cam.width / cam.zoom - WORLD_WIDTH) / 2);
    const padY = Math.max(0, (cam.height / cam.zoom - WORLD_HEIGHT) / 2);
    cam.setBounds(-padX, -padY, WORLD_WIDTH + padX * 2, WORLD_HEIGHT + padY * 2);
  }

  private maxZoom(): number {
    return this.minZoom() * 4;
  }

  /** Zooming out stops once the whole village fits in the window. */
  private minZoom(): number {
    return fitZoom(this.cameras.main, VIEW, NATIVE_ZOOM);
  }

  // ---------------------------------------------------------------------------
  // Slot management
  // ---------------------------------------------------------------------------

  private addToSlot(buildingId: BuildingId, heroId: string): void {
    let slots = this.buildingSlots.get(buildingId);
    if (slots === undefined) {
      slots = [];
      this.buildingSlots.set(buildingId, slots);
    }
    takeSpot(slots, heroId, this.isKnight(heroId) ? 0 : this.reservedSpots(buildingId));
    this.heroBuildingMap.set(heroId, buildingId);
  }

  /** The barracks' first spots face the scarecrows and are kept for knights. */
  private reservedSpots(buildingId: BuildingId): number {
    return buildingId === 'barracks' ? TRAINING_SPOTS.length : 0;
  }

  /** Waits inside its building because every spot drawn there is taken. */
  private waitsInside(heroId: string): boolean {
    const buildingId = this.heroBuildingMap.get(heroId);
    if (buildingId === undefined || buildingId === 'tavern') return false;
    return waitsInside(this.buildingSlots.get(buildingId) ?? [], heroId, getBuildingSlots(buildingId).length);
  }

  private isKnight(heroId: string): boolean {
    const look = this.heroes.get(heroId)?.look;
    return look?.kind === 'person' && look.role === 'knight';
  }

  private removeFromSlot(heroId: string): BuildingId | undefined {
    const oldBuildingId = this.heroBuildingMap.get(heroId);
    if (oldBuildingId !== undefined) {
      const slots = this.buildingSlots.get(oldBuildingId);
      if (slots !== undefined) {
        // A knight waiting in line takes the training spot just freed.
        freeSpot(slots, heroId, this.reservedSpots(oldBuildingId), (id) => this.isKnight(id));
        promoteWaiting(slots, this.reservedSpots(oldBuildingId), getBuildingSlots(oldBuildingId).length);
      }
      this.heroBuildingMap.delete(heroId);
    }
    return oldBuildingId;
  }

  private repositionBuilding(
    buildingId: BuildingId,
    placeNow: ReadonlySet<string> = new Set(),
    exitDelays: ReadonlyMap<string, number> = new Map(),
  ): void {
    const slots = this.buildingSlots.get(buildingId);
    if (slots === undefined || slots.length === 0) return;

    const door = getBuildingDoor(buildingId);
    if (buildingId === 'tavern') {
      // Everyone walks in through the door; those already inside stay put.
      for (const id of slots) {
        const hero = id === undefined ? undefined : this.heroes.get(id);
        hero?.setTraining(null);
        if (hero !== undefined && !hero.isHidden) hero.moveTo(door.x, door.y, hero.currentActivity);
      }
      return;
    }
    const spots = getBuildingSlots(buildingId);
    const shown = spots.length;
    let comingOut = exitDelays.size;
    for (let i = 0; i < slots.length; i++) {
      const id = slots[i];
      const hero = id === undefined ? undefined : this.heroes.get(id);
      if (hero === undefined) continue;
      const { inside, staysHidden, comesOut } = spotPlacement(i, shown, hero.isHidden);
      const spot = inside ? door : spots[i]!;
      const training = inside ? null : trainingAt(spot);
      hero.setTraining(training === null ? null : { scarecrow: this.scarecrows[training.scarecrow]!, face: training.face });
      // Heroes promoted from inside come out one by one, like at the tavern.
      const delay = exitDelays.get(hero.id) ?? (comesOut ? comingOut++ * TAVERN_EXIT_STAGGER_MS : 0);
      hero.setInside(inside, inside && placeNow.has(hero.id));
      if (placeNow.has(hero.id) || staysHidden) hero.placeAt(spot.x, spot.y);
      else hero.moveTo(spot.x, spot.y, hero.currentActivity, delay);
    }
  }

  // ---------------------------------------------------------------------------
  // Agent update handler
  // ---------------------------------------------------------------------------

  private handleAgentUpdate(agents: AgentState[]): void {
    const now = Date.now();

    const visible = agents.filter((a) => (hideAt(a) ?? Infinity) >= now);
    this.scheduleExpiry(agents, visible.map(hideAt).filter((t): t is number => t !== null));

    this.agentsById = new Map(agents.map((a) => [a.id, a]));

    // Remove heroes no longer visible
    for (const [id, hero] of this.heroes) {
      if (!visible.some((a) => a.id === id)) {
        const oldBuilding = this.removeFromSlot(id);
        hero.destroy();
        this.heroes.delete(id);
        if (oldBuilding !== undefined) {
          this.repositionBuilding(oldBuilding);
        }
      }
    }

    // Track which buildings need repositioning
    const buildingsToReposition = new Set<BuildingId>();

    // Parents first, so a critter can follow the building its parent just took.
    const firstLoad = !this.placedFirstAgents;
    this.placedFirstAgents = true;
    const placeNow = new Set<string>();
    const exitDelays = new Map<string, number>();
    const ordered = [...visible].sort((a, b) => (a.depth ?? 0) - (b.depth ?? 0));
    for (const agent of ordered) {
      let existing = this.heroes.get(agent.id);
      const look = lookForAgent(agent);
      const parentBuilding = agent.parentId === undefined ? undefined : this.heroBuildingMap.get(agent.parentId);
      const { building: buildingId, inside } = destinationFor(agent, look, parentBuilding);

      // Look and color are baked into the sprite sheet. They change only when
      // a subagent's parent shows up after it (color adoption): rebuild in place.
      let spawnAt = this.heroSpawn;
      if (existing !== undefined && lookKey(existing.look) !== lookKey(look)) {
        spawnAt = { x: existing.x, y: existing.y };
        const oldBuilding = this.removeFromSlot(agent.id);
        existing.destroy();
        this.heroes.delete(agent.id);
        if (oldBuilding !== undefined) buildingsToReposition.add(oldBuilding);
        existing = undefined;
      }

      if (existing === undefined) {
        // Already resting when first seen: start inside the tavern instead of walking there.
        const startsInside = inside && spawnAt === this.heroSpawn;
        if (startsInside) spawnAt = getBuildingDoor('tavern');
        const hero = new HeroSprite(this, agent.id, look, spawnAt.x, spawnAt.y);
        hero.setInside(inside, startsInside);
        hero.setActivity(agent.currentActivity);
        hero.setStatus(agent.status);
        hero.setBusy(agent.busy);
        hero.setPermission(agent.permission !== undefined);
        hero.setErrorTimestamp(agent.lastErrorAt);
        hero.setContextBarVisible(this.showContextBars);
        hero.setContext(agent.context);
        hero.setActiveSkill(agent.activeSkill);
        this.heroes.set(agent.id, hero);
        if (firstLoad) placeNow.add(agent.id);
        else if (spawnAt === this.heroSpawn) exitDelays.set(agent.id, exitDelays.size * TAVERN_EXIT_STAGGER_MS);
        hero.setSelected(agent.id === this.selectedId);
        hero.setInteractiveForSelection(
          () => eventBridge.emit('hero:clicked', agent.id),
          (over) => {
            if (over) this.hoverId = agent.id;
            else if (this.hoverId === agent.id) this.hoverId = null;
            this.wakeLoop();
          },
        );
        this.addToSlot(buildingId, agent.id);
        buildingsToReposition.add(buildingId);
        continue;
      }

      const staysInside = inside || this.waitsInside(agent.id);
      if (existing.isHidden && !staysInside) exitDelays.set(agent.id, exitDelays.size * TAVERN_EXIT_STAGGER_MS);
      existing.setInside(staysInside);
      existing.setStatus(agent.status);
      existing.setBusy(agent.busy);
      existing.setPermission(agent.permission !== undefined);
      existing.setErrorTimestamp(agent.lastErrorAt);
      existing.setContext(agent.context);
      existing.setActiveSkill(agent.activeSkill);
      if (this.heroBuildingMap.get(agent.id) !== buildingId) {
        existing.setActivity(agent.currentActivity);
        const oldBuilding = this.removeFromSlot(agent.id);
        this.addToSlot(buildingId, agent.id);
        if (oldBuilding !== undefined) buildingsToReposition.add(oldBuilding);
        buildingsToReposition.add(buildingId);
      } else if (existing.currentActivity !== agent.currentActivity) {
        existing.setActivity(agent.currentActivity);
      }
    }

    for (const buildingId of buildingsToReposition) {
      this.repositionBuilding(buildingId, placeNow, exitDelays);
    }

    // The post office sends every external call, even one the agent already moved on from or that is hidden.
    for (const id of dovesToLaunch(this.externalCalls, new Set(this.doves.keys()), agents)) this.launchDove(id);
  }

  /** A dove with a letter leaves the post office and flies off the map; it outlives its agent. */
  private launchDove(agentId: string): void {
    if (!this.anims.exists('dove-flap')) {
      this.anims.create({
        key: 'dove-flap',
        frames: this.anims.generateFrameNumbers(DOVE_SHEET.key, { start: 0, end: DOVE_SHEET.frames - 1 }),
        frameRate: DOVE_FPS,
        repeat: -1,
      });
    }
    const door = getBuildingDoor('post');
    const dove = snapToPixels(this.add.sprite(door.x, door.y - DOVE_CLEARANCE - (DOVE_SHEET.frameHeight * SPRITE_SCALE) / 2, DOVE_SHEET.key, 0)).setScale(SPRITE_SCALE).setDepth(WORLD_HEIGHT + 1).play('dove-flap');
    this.doves.set(agentId, dove);
    dove.once(Phaser.GameObjects.Events.DESTROY, () => {
      if (this.doves.get(agentId) === dove) this.doves.delete(agentId);
    });
    this.tweens.add({
      targets: dove,
      x: WORLD_WIDTH + DOVE_SHEET.frameWidth,
      y: door.y - 160,
      duration: DOVE_FLIGHT_MS,
      ease: 'Sine.easeIn',
      onComplete: () => dove.destroy(),
    });
  }

  /** Timers that work while the loop sleeps: Phaser's clock stops with it. */
  private scheduleExpiry(agents: AgentState[], hideTimes: number[]): void {
    if (this.expiryTimer !== null) clearTimeout(this.expiryTimer);
    this.expiryTimer = null;
    if (hideTimes.length === 0) return;
    const delay = Math.max(0, Math.min(...hideTimes) - Date.now()) + 1000;
    this.expiryTimer = setTimeout(() => {
      this.expiryTimer = null;
      this.wakeLoop();
      this.handleAgentUpdate(agents);
    }, delay);
  }

  /** Hovered hero first, else the selected one; React draws the tooltip at this viewport point. */
  private emitTooltipAnchor(): void {
    // pointerout never fires for a sprite that is destroyed or hidden, so drop a stale hover here.
    const hovered = this.hoverId === null ? undefined : this.heroes.get(this.hoverId);
    if (hovered === undefined || hovered.isHidden) this.hoverId = null;
    const hero = (this.hoverId !== null ? hovered : undefined)
      ?? (this.selectedId === null ? undefined : this.heroes.get(this.selectedId));
    let anchor: TooltipAnchor | null = null;
    const cam = this.cameras.main;
    // A pinned tooltip whose hero is scrolled out of view would hang on the window edge pointing at nothing.
    if (hero !== undefined && (cam.worldView.contains(hero.x, hero.y) || cam.worldView.contains(hero.x, hero.tooltipY))) {
      if (this.canvasBox === null) {
        const rect = this.game.canvas.getBoundingClientRect();
        this.canvasBox = { left: rect.left, top: rect.top, width: rect.width };
      }
      const toView = (y: number) => worldToViewport({ x: hero.x, y }, cam.worldView, cam.zoom, this.canvasBox!, this.game.canvas.width);
      const head = toView(hero.tooltipY);
      anchor = { id: hero.id, x: head.x, y: head.y, bottom: toView(hero.y).y };
    }
    const key = anchor === null ? '' : `${anchor.id}:${anchor.x}:${anchor.y}`;
    if (key === this.tooltipKey) return;
    this.tooltipKey = key;
    eventBridge.emit('tooltip:anchor', anchor);
  }

}
