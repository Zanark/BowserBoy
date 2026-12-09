import * as THREE from 'three';
import { canvasTexture, createHandheld, createLcdGeometries, createWood } from './handheld.js';
import { GameShelves } from './game-boxes.js';
import { createDeskLamp, createRoomLighting, ScreenIllumination } from './lighting.js';
import { lcdPaintBounds } from './screen-paint.js';
import { brandImage } from './brand.js';
import { cartridgeFramingDuration, cartridgeSlideDuration, nextCartridgeElapsed } from './cartridge-motion.js';
import { nextTransitionElapsed } from './transition-motion.js';
import { createDsHandheld } from './ds-handheld.js';
import { createPearBoy } from './pear-boy.js';
import { createAxolotlLamp } from './axolotl-lamp.js';
import { DeskMotion, PearMotion } from './pear-motion.js';
import { nearestDeskPosition } from './desk-clearance.js';
import { drawLcdCrt } from './lcd-crt.js';

const tableQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, -.2));
const playQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.035, -.025, 0));
const playPosition = new THREE.Vector3(0, 3.5, 0);
const tablePosition = new THREE.Vector3(-.6, .68, .4);
const dsTablePosition = new THREE.Vector3(10.3, .32, -7.2);
const dsTableQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, -.4));
// Keep the upright face behind the lamp's emitting surface, not backlit in front of it.
const dsPlayPosition = new THREE.Vector3(-2, 5.1, -8);
const dsPlayQuaternion = new THREE.Quaternion();
const dsTableHinge = THREE.MathUtils.degToRad(70);
const pearHome = new THREE.Vector3(15.3, 0, 7.3);
const axolotlHome = new THREE.Vector3(3, 0, 7.7);

export class HandheldScene {
  constructor(host, { onTools, onView, onError, onLamp, onConsole }) {
    this.host = host;
    this.onView = onView;
    this.onError = onError;
    this.onConsole = onConsole;
    this.console = 'gba';
    this.dsInspectAction = 'body';
    this.dsGameplayPose = null;
    this.mode = 'table';
    this.nativeBusy = false;
    this.displayFrames = { gba: 0, ds: 0 };
    this.onNativeFrame = () => {
      if (this.console === 'gba') this.render(performance.now());
    };
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = .018;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.localClippingEnabled = true;
    this.canvas = this.renderer.domElement;
    const gl = this.renderer.getContext();
    this.paintSyncAvailable = ['fenceSync', 'clientWaitSync', 'deleteSync', 'flush']
      .every(method => typeof gl[method] === 'function');
    this.paintFences = [];
    this.restoreRoomGpu = () => {
      this.paintFences.length = 0;
      this.paintFence = null;
      this.paintSyncFailed = false;
      this.nextPaint = 0;
      this.changed = true;
      this.screenIllumination.clear();
      for (const illumination of this.dsScreenIllumination) illumination.clear();
    };
    this.canvas.addEventListener('webglcontextrestored', this.restoreRoomGpu);
    this.canvas.id = 'scene-canvas';
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute('aria-label', 'Interactive 3D desk. Drag a console, pear-boy or axolotl in 3D, scroll for depth, release to drop. Console orientation stays fixed while moving. Click a console to play; click pear-boy or the small axolotl to switch their light. Dock movement controls: arrows move, Page Up/Down lift, Enter drops, Escape cancels. Inspect: drag or arrows rotate, plus/minus zoom.');
    host.append(this.canvas);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#000000');
    this.camera = new THREE.PerspectiveCamera(36, 1, .1, 500);
    this.lookAt = new THREE.Vector3();
    this.lamp = createDeskLamp();
    this.scene.add(this.lamp.root);
    this.setLamp(true);
    this.roomLighting = createRoomLighting();
    this.scene.add(this.roomLighting);
    this.setRoomLights(false);
    const tableWood = createWood();
    tableWood.repeat.set(1000 / 16, 26 / 11.5);
    const edgeWood = createWood();
    edgeWood.repeat.set(1000 / 16, 2.4 / 11.5);
    const tabletop = new THREE.MeshStandardMaterial({ map: tableWood, color: '#cfb28f', roughness: .83 });
    const edge = new THREE.MeshStandardMaterial({ map: edgeWood, color: '#8d5734', roughness: .88 });
    const table = new THREE.Mesh(new THREE.BoxGeometry(1000, 2.4, 26),
      [edge, edge, tabletop, edge, edge, edge]);
    table.position.set(0, -1.2, -3);
    table.castShadow = table.receiveShadow = true;
    table.name = 'Wooden tabletop';
    this.scene.add(table);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000),
      new THREE.MeshStandardMaterial({ color: '#aa927c', roughness: 1 }));
    wall.name = 'Warm plaster room wall';
    wall.position.set(0, 464.5, -16);
    wall.receiveShadow = true;
    this.scene.add(wall);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(180, 180),
      new THREE.MeshStandardMaterial({ color: '#c6bda9', roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -35;
    floor.name = 'Room floor';
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.deskObjects = [];
    this.model = createHandheld();
    this.model.root.userData.console = 'gba';
    this.screenCurved = true;
    this.screenIllumination = new ScreenIllumination(this.model.screen, this.renderer);
    this.scene.add(this.model.root);
    this.model.root.position.copy(tablePosition);
    this.model.root.quaternion.copy(tableQuaternion);
    this.ds = createDsHandheld();
    // Opaque LCD depth rejects covered shell fragments before their physical-light shading.
    for (const screen of [this.model.screen, ...this.ds.screens]) screen.renderOrder = -1;
    this.dsScreenIllumination = this.ds.screens.map(screen => new ScreenIllumination(screen, this.renderer));
    for (const illumination of this.dsScreenIllumination) {
      illumination.light.visible = illumination.controlSpill.visible = false;
    }
    this.ds.root.position.copy(dsTablePosition);
    this.ds.root.quaternion.copy(dsTableQuaternion);
    this.scene.add(this.ds.root);
    this.gameShelves = new GameShelves(this, { enabled: false });
    this.pear = createPearBoy();
    this.pear.root.position.copy(pearHome);
    this.pearMotion = new PearMotion(this.pear.root.position);
    this.pear.resetLimbs();
    this.scene.add(this.pear.root);
    this.axolotl = createAxolotlLamp();
    this.axolotl.root.position.copy(axolotlHome);
    this.axolotl.root.rotation.y = .3;
    this.scene.add(this.axolotl.root);
    const axolotlBounds = new THREE.Box3().setFromObject(this.axolotl.root).translate(axolotlHome.clone().negate());
    this.axolotlMotion = new DeskMotion(this.axolotl.root.position, {
      bounds: axolotlBounds,
      workspace: new THREE.Box3(
        new THREE.Vector3(-22 - axolotlBounds.min.x, 0, -11.5 - axolotlBounds.min.z),
        new THREE.Vector3(24 - axolotlBounds.max.x, 25, 9.5 - axolotlBounds.max.z)),
    });
    this.axolotlOn = true;
    this.axolotlBrightness = .5;
    this.updateAxolotlLight();
    this.consoleHomes = {};
    this.consolePoses = {};
    this.consoleMotions = {};
    for (const [system, model] of [['gba', this.model], ['ds', this.ds]]) {
      const { root } = model;
      this.consoleHomes[system] = root.position.clone();
      this.consolePoses[system] = { position: root.position.clone(), rotation: root.quaternion.clone() };
      const bounds = new THREE.Box3().setFromObject(root).translate(root.position.clone().negate());
      const workspace = new THREE.Box3(
        new THREE.Vector3(-22 - bounds.min.x, root.position.y, -11.5 - bounds.min.z),
        new THREE.Vector3(24 - bounds.max.x, 25, 9.5 - bounds.max.z));
      this.consoleMotions[system] = new DeskMotion(root.position, { bounds, workspace });
    }
    this.deskPropHomes = new Map(this.deskObjects.map(object => [object, object.position.clone()]));
    this.pearOn = true;
    this.pearBrightness = .7;
    this.updatePearLight();
    this.dsReflectionCube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
    this.dsReflectionCamera = new THREE.CubeCamera(.1, 1500, this.dsReflectionCube);
    this.dsReflectionFilter = new THREE.PMREMGenerator(this.renderer);
    this.dsReflectiveMaterials = new Set();
    this.ds.root.traverse(object => {
      if (object.material?.isMeshPhysicalMaterial) this.dsReflectiveMaterials.add(object.material);
    });
    this.pressed = new Set();
    this.controlGroups = [...new Set([...this.model.controls.values()].map(({ mesh }) => mesh))]
      .filter((mesh) => mesh !== this.model.controls.get('power').mesh)
      .map((mesh) => ({ mesh, ids: [...this.model.controls].filter(([, value]) => value.mesh === mesh).map(([id]) => id) }));
    this.showPowerOff();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.zoom = 1;
    this.playZoom = .5;
    this.drag = null;
    this.inspectionPointers = new Map();
    this.pinch = null;
    this.canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      this.canvas.focus({ preventScroll: true });
      const hit = this.pick(event);
      let gameObject = hit?.object;
      while (gameObject && !gameObject.userData.gameSlot) gameObject = gameObject.parent;
      if (gameObject?.userData.gameSlot) {
        if (!this.transition && !this.gameShelves.motion && !this.consoleMove && !this.companionMove) {
          this.onGameSlot?.(gameObject.userData.gameSlot);
        }
        return;
      }
      if (this.gameShelves.motion) return;
      if (!this.transition && hit?.object.userData.dsStylus && this.mode !== 'inspecting') {
        this.dsController?.pickUpStylus(event);
        return;
      }
      if (this.dsController?.stylusHeld && this.console === 'ds' && this.mode === 'playing') return;
      if (this.consoleMove) return;
      if (this.companionMove) {
        const move = this.companionMove;
        if (move.pointerId === undefined && this.mode === 'table' && !this.transition) {
          const point = this.tablePoint(event);
          if (point && this.moveCompanionTo(move.lamp, point)) this.finishCompanionMove(move.lamp);
        }
        return;
      }
      if (this.mode === 'table' && !this.transition && hit?.object.userData.pearBoy) {
        this.beginPearMove(event, hit.point);
        return;
      }
      if (!this.transition && hit?.object.userData.lampToggle) { onLamp(); return; }
      if (!this.transition && hit?.object.userData.axolotlLamp) {
        if (this.mode === 'table') this.beginAxolotlMove(event, hit.point);
        else this.setAxolotlEnabled(!this.axolotlOn);
        return;
      }
      if (this.mode === 'table' && !this.transition && hit) {
        let object = hit.object;
        while (object && !object.userData.console) object = object.parent;
        if (object?.userData.console) {
          this.beginConsoleMove(object.userData.console, event, hit.point);
          return;
        }
      }
      if (this.mode === 'inspecting') {
        if (this.transition) return;
        this.inspectionPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (this.inspectionPointers.size === 1) {
          this.beginInspectionDrag(event.pointerId, event);
        } else if (this.inspectionPointers.size === 2) {
          const [a, b] = this.inspectionPointers.values();
          this.pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.zoom };
          this.drag = null;
        }
        this.canvas.setPointerCapture(event.pointerId);
      } else if (!this.transition) {
        if (!hit) return;
        if (this.mode === 'table') this.setView('playing');
        else if (hit.object.userData.tools) onTools();
      }
    });
    this.canvas.addEventListener('pointermove', (event) => {
      if (this.consoleMove?.pointerId === event.pointerId) {
        const move = this.consoleMove;
        move.moved ||= Math.hypot(event.clientX - move.x, event.clientY - move.y) > 4;
        const point = this.tablePoint(event, move.plane);
        if (move.moved && point) this.moveConsoleTo(point.add(move.offset));
        return;
      }
      if (this.companionMove?.pointerId === event.pointerId) {
        const move = this.companionMove;
        move.moved ||= Math.hypot(event.clientX - move.x, event.clientY - move.y) > 4;
        const point = this.tablePoint(event);
        if (move.moved && point) this.moveCompanionTo(move.lamp, point.add(move.offset));
        return;
      }
      if (this.inspectionPointers.has(event.pointerId)) {
        this.inspectionPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      }
      if (this.pinch && this.inspectionPointers.size === 2) {
        const [a, b] = this.inspectionPointers.values();
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (distance > 0) this.setZoom(this.pinch.zoom * this.pinch.distance / distance);
      } else if (this.drag?.id === event.pointerId) {
        if (this.console === 'ds' && this.dsInspectAction === 'hinge') {
          this.setDsHinge(this.drag.hinge - (event.clientY - this.drag.y) * .4);
        } else {
          const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (event.clientX - this.drag.x) * .008);
          const pitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (event.clientY - this.drag.y) * .008);
          this.activeModel.root.quaternion.copy(yaw.multiply(pitch).multiply(this.drag.rotation));
          this.reframeDsPose();
        }
      } else {
        const hit = this.pick(event);
        this.dsController?.hoverStylus(!!hit?.object.userData.dsStylus);
        this.canvas.style.cursor = this.mode === 'inspecting' || (this.mode === 'table' && hit) ?
          'grab' : hit ? 'pointer' : 'default';
      }
    });
    this.canvas.addEventListener('touchstart', event => {
      // An owned drag must not consume the next dock tap as a native gesture.
      if (this.companionMove?.pointerId !== undefined || this.consoleMove?.pointerId !== undefined) event.preventDefault();
    }, { passive: false });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      this.canvas.addEventListener(name, (event) => {
        if (this.consoleMove?.pointerId === event.pointerId) {
          this.finishConsoleMove(name !== 'pointerup', name === 'pointerup');
          return;
        }
        if (this.companionMove?.pointerId === event.pointerId) {
          const move = this.companionMove;
          this.finishCompanionMove(move.lamp, name !== 'pointerup', name === 'pointerup' && !move.moved);
          return;
        }
        this.inspectionPointers.delete(event.pointerId);
        this.drag = null;
        this.pinch = null;
        if (this.inspectionPointers.size === 1) {
          const [id, point] = this.inspectionPointers.entries().next().value;
          this.beginInspectionDrag(id, { clientX: point.x, clientY: point.y });
        }
      });
    }
    this.canvas.addEventListener('wheel', (event) => {
      if (this.consoleMove) {
        event.preventDefault();
        const move = this.consoleMove, motion = this.consoleMotions[move.system];
        const offset = this.camera.getWorldDirection(new THREE.Vector3())
          .multiplyScalar(THREE.MathUtils.clamp(event.deltaY * .015, -2, 2));
        const previous = motion.position.clone();
        if (this.moveConsoleTo(previous.clone().add(offset))) {
          move.moved = true;
          move.plane.translate(motion.position.clone().sub(previous));
        }
        return;
      }
      if (this.companionMove) {
        event.preventDefault();
        const move = this.companionMove, root = this[move.lamp].root;
        const direction = this.camera.getWorldDirection(new THREE.Vector3());
        const offset = direction.multiplyScalar(THREE.MathUtils.clamp(event.deltaY * .015, -2, 2));
        const previous = root.position.clone();
        if (this.moveCompanionTo(move.lamp, previous.clone().add(offset))) {
          move.moved = true;
          move.plane.translate(root.position.clone().sub(previous));
        }
        return;
      }
      if (this.mode !== 'inspecting') return;
      event.preventDefault();
      this.setZoom(this.zoom * Math.exp(event.deltaY * .001));
    }, { passive: false });
    this.canvas.addEventListener('keydown', (event) => {
      if (this.consoleMove && !event.ctrlKey && !event.altKey && !event.metaKey) {
        const steps = {
          ArrowLeft: [-.65, 0, 0], ArrowRight: [.65, 0, 0],
          ArrowUp: [0, 0, -.65], ArrowDown: [0, 0, .65],
          PageUp: [0, .65, 0], PageDown: [0, -.65, 0],
        };
        const motion = this.consoleMotions[this.consoleMove.system];
        if (steps[event.code]) {
          event.preventDefault();
          this.consoleMove.moved = true;
          this.moveConsoleTo(motion.position.clone().add(new THREE.Vector3(...steps[event.code])));
          motion.velocity.set(0, 0, 0);
        } else if (event.code === 'Enter' || event.code === 'Escape') {
          event.preventDefault();
          this.finishConsoleMove(event.code === 'Escape');
        }
        return;
      }
      if (this.companionMove && !this.transition && !event.ctrlKey && !event.altKey && !event.metaKey) {
        const move = this.companionMove, motion = this[`${move.lamp}Motion`];
        const steps = {
          ArrowLeft: [-.65, 0, 0], ArrowRight: [.65, 0, 0],
          ArrowUp: [0, 0, -.65], ArrowDown: [0, 0, .65],
          PageUp: [0, .65, 0], PageDown: [0, -.65, 0],
        };
        if (steps[event.code]) {
          event.preventDefault();
          move.moved = true;
          this.moveCompanionTo(move.lamp, motion.position.clone().add(new THREE.Vector3(...steps[event.code])));
          motion.velocity.set(0, 0, 0);
        } else if (event.code === 'Enter' || event.code === 'Escape') {
          event.preventDefault();
          this.finishCompanionMove(move.lamp, event.code === 'Escape');
        }
        return;
      }
      if (this.mode !== 'inspecting' || event.ctrlKey || event.altKey || event.metaKey) return;
      const rotations = { ArrowLeft: [0, -.15], ArrowRight: [0, .15], ArrowUp: [-.15, 0], ArrowDown: [.15, 0] };
      if (rotations[event.code]) {
        event.preventDefault();
        if (this.transition || (this.console === 'ds' && this.dsGameplayPose)) return;
        const [pitch, yaw] = rotations[event.code];
        if (this.console === 'ds' && this.dsInspectAction === 'hinge') {
          this.setDsHinge(this.dsHinge + (['ArrowUp', 'ArrowRight'].includes(event.code) ? 5 : -5));
        } else {
          this.activeModel.root.quaternion.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0)));
          this.reframeDsPose();
        }
      } else if (['Equal', 'NumpadAdd', 'Minus', 'NumpadSubtract', 'Home'].includes(event.code)) {
        event.preventDefault();
        if (event.code === 'Home') {
          if (this.transition || (this.console === 'ds' && this.dsGameplayPose)) return;
          this.activeModel.root.quaternion.copy(this.console === 'ds' ? dsPlayQuaternion : playQuaternion);
          if (this.console === 'ds') this.setDsHinge(180);
          this.setZoom(1);
        } else this.setZoom(this.zoom * (['Equal', 'NumpadAdd'].includes(event.code) ? .9 : 1.1));
      }
    });
    this.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      onError(new Error('The 3D graphics context was lost. Your saves are unchanged; wait for graphics to recover or export a backup from Cartridges.'));
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.host.dispatchEvent(new CustomEvent('graphics-restored'));
    });
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.cancelPearOnBlur = () => { this.finishPearMove(true); this.finishAxolotlMove(true); this.finishConsoleMove(true); };
    window.addEventListener('blur', this.cancelPearOnBlur);
    this.pearCursor = null;
    this.pearGaze = new THREE.Vector2();
    this.trackPearCursor = event => {
      if (event.pointerType === 'touch') return;
      this.pearCursor ??= new THREE.Vector2();
      this.pearCursor.set(event.clientX, event.clientY);
    };
    this.clearPearCursor = () => { this.pearCursor = null; };
    window.addEventListener('pointermove', this.trackPearCursor);
    document.addEventListener('pointerleave', this.clearPearCursor);
    window.addEventListener('blur', this.clearPearCursor);
    this.resize();
    this.camera.position.copy(this.cameraTarget);
    this.lookAt.copy(this.lookTarget);
    this.camera.lookAt(this.lookAt);
  }

  get activeModel() { return this.console === 'ds' ? this.ds : this.model; }

  async waitForFirstPaint() {
    const gl = this.renderer.getContext();
    let fence = null;
    try {
      await new Promise((resolve, reject) => {
        const check = () => {
          try {
            if (gl.isContextLost() || this.paintSyncFailed) {
              reject(new Error('The first 3D frame could not finish. Reload to retry graphics.'));
              return;
            }
            if (this.lastPaint === undefined || this.changed || this.dsReflectionsDirty) {
              requestAnimationFrame(check);
              return;
            }
            if (!this.paintSyncAvailable) { resolve(); return; }
            if (!fence) {
              fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
              if (!fence) {
                reject(new Error('The first 3D frame could not be synchronized.'));
                return;
              }
              gl.flush();
            }
            const status = gl.clientWaitSync(fence, 0, 0);
            if (status === gl.WAIT_FAILED) reject(new Error('The first 3D frame did not complete.'));
            else if (status === gl.TIMEOUT_EXPIRED) requestAnimationFrame(check);
            else resolve();
          } catch (error) {
            reject(error);
          }
        };
        requestAnimationFrame(check);
      });
    } finally {
      if (fence) gl.deleteSync(fence);
    }
  }

  get dsHinge() { return 180 - THREE.MathUtils.radToDeg(this.ds.lid.rotation.x); }

  beginInspectionDrag(id, event) {
    if (this.console === 'ds' && this.dsGameplayPose) { this.drag = null; return; }
    this.drag = { id, x: event.clientX, y: event.clientY,
      rotation: this.activeModel.root.quaternion.clone(), hinge: this.dsHinge };
  }

  setDsInspectAction(action) {
    if (!['body', 'hinge'].includes(action)) throw new Error('Unknown DS inspection control.');
    this.dsInspectAction = action;
    this.drag = this.pinch = null;
    this.inspectionPointers.clear();
  }

  setDsHinge(degrees) {
    if (!Number.isFinite(degrees)) throw new Error('Invalid DS hinge opening.');
    if (this.console !== 'ds' || this.mode !== 'inspecting' || this.transition || this.dsGameplayPose) return;
    this.ds.lid.rotation.x = THREE.MathUtils.degToRad(180 - THREE.MathUtils.clamp(degrees, 30, 180));
    this.reframeDsPose();
    this.host.dispatchEvent(new CustomEvent('ds-pose-change'));
  }

  setDsPoseLocked(locked) {
    if (typeof locked !== 'boolean') throw new Error('Invalid DS orientation lock.');
    if (this.console !== 'ds' || this.mode !== 'inspecting' || this.transition) return;
    this.dsGameplayPose = locked ? { rotation: this.ds.root.quaternion.clone(), hinge: this.ds.lid.rotation.x } : null;
    this.drag = this.pinch = null;
    this.inspectionPointers.clear();
    this.host.dispatchEvent(new CustomEvent('ds-pose-change'));
  }

  reframeDsPose() {
    if (this.console !== 'ds' || this.mode !== 'inspecting' || this.transition) return;
    this.changed = this.dsReflectionsDirty = true;
    this.updateCameraTargets();
    this.ds.root.position.copy(this.playTarget);
    this.camera.position.copy(this.cameraTarget);
    this.lookAt.copy(this.lookTarget);
    this.updateViewMatrices();
  }

  updateViewMatrices() {
    // Projection and touch rays must not depend on the next eligible GPU paint.
    this.camera.lookAt(this.lookAt);
    this.camera.updateWorldMatrix(true, false);
    this.activeModel.root.updateWorldMatrix(true, true);
    this.dsController?.projectControls();
  }

  dsPoseBounds(rotation, hinge) {
    this.ds.root.updateWorldMatrix(true, true);
    const rootMatrix = new THREE.Matrix4().compose(dsPlayPosition, rotation, this.ds.root.scale);
    const rootDelta = rootMatrix.clone().multiply(this.ds.root.matrixWorld.clone().invert());
    const lidMatrix = new THREE.Matrix4().compose(this.ds.lid.position,
      new THREE.Quaternion().setFromEuler(new THREE.Euler(hinge, 0, 0)), this.ds.lid.scale);
    const lidDelta = rootMatrix.clone().multiply(lidMatrix).multiply(this.ds.lid.matrixWorld.clone().invert());
    const bounds = new THREE.Box3();
    this.ds.root.traverse(object => {
      if (!object.geometry) return;
      let parent = object;
      while (parent !== this.ds.root && parent !== this.ds.lid) parent = parent.parent;
      if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
      const matrix = (parent === this.ds.lid ? lidDelta : rootDelta).clone().multiply(object.matrixWorld);
      bounds.union(object.geometry.boundingBox.clone().applyMatrix4(matrix));
    });
    return bounds;
  }

  selectConsole(system) {
    this.finishPearMove(true);
    this.finishAxolotlMove(true);
    this.finishConsoleMove(true);
    if (!['gba', 'ds'].includes(system)) throw new Error('Unknown console.');
    if (system === this.console) { this.setView('playing'); return; }
    this.activeModel.root.position.copy(this.consolePoses[this.console].position);
    this.activeModel.root.quaternion.copy(this.consolePoses[this.console].rotation);
    if (this.console === 'ds') this.ds.lid.rotation.x = dsTableHinge;
    this.transition = this.cameraMotion = null;
    this.console = system;
    this.host.dataset.console = system;
    this.mode = 'table';
    this.setView('playing');
  }

  setScreenFullscreen(focused) {
    if (!focused) {
      this.lastRender = null;
      this.nextPaint = 0;
      this.renderedLastFrame = false;
      this.changed = true;
    }
    this.renderer.setAnimationLoop(focused ? null : (time) => this.render(time));
  }

  pick(event) {
    const bounds = this.canvas.getBoundingClientRect();
    this.pointer.set((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top) / bounds.height * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    return this.raycaster.intersectObjects([this.model.root, this.ds.root, this.lamp.root, this.pear.root, this.axolotl.root,
      this.gameShelves.root, ...this.gameShelves.lastCards.values()], true)
      .find(hit => hit.object !== this.pear.root.getObjectByName('pear-boy soft contact shadow') &&
        !(this.dsController?.stylusHeld && hit.object.userData.dsStylus) && (() => {
          for (let object = hit.object; object; object = object.parent) if (!object.visible) return false;
          return true;
        })());
  }

  tablePoint(event, plane = this.companionMove?.plane ?? new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)) {
    const bounds = this.canvas.getBoundingClientRect();
    this.pointer.set((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top) / bounds.height * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    return this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  }

  updatePearLight() {
    for (const light of this.pear.lights) {
      light.visible = this.pearOn;
      light.intensity = 800 * this.pearBrightness;
    }
    this.pear.body.material.emissiveIntensity = this.pearOn ? 110 * this.pearBrightness : 0;
    this.changed = this.dsReflectionsDirty = true;
    this.host.dispatchEvent(new CustomEvent('pear-change'));
  }

  setPearEnabled(enabled) {
    if (typeof enabled !== 'boolean') throw new Error('Invalid pear-boy power state.');
    this.pearOn = enabled;
    this.updatePearLight();
  }

  setPearBrightness(value) {
    if (!Number.isFinite(value) || value < .1 || value > 1) throw new Error('pear-boy brightness must be between 10% and 100%.');
    this.pearBrightness = value;
    this.updatePearLight();
  }

  updateAxolotlLight() {
    this.axolotl.light.intensity = this.axolotlOn ? 260 * this.axolotlBrightness : 0;
    this.axolotl.silicone.emissiveIntensity = this.axolotlOn ? 90 * this.axolotlBrightness : 0;
    this.axolotl.pink.emissiveIntensity = this.axolotlOn ? 48 * this.axolotlBrightness : 0;
    this.changed = this.lightingChanged = this.dsReflectionsDirty = true;
    this.host.dispatchEvent(new CustomEvent('axolotl-change'));
  }

  setAxolotlEnabled(enabled) {
    if (typeof enabled !== 'boolean') throw new Error('Invalid axolotl power state.');
    this.axolotlOn = enabled;
    this.updateAxolotlLight();
  }

  setAxolotlBrightness(value) {
    if (value !== .5 && value !== 1) throw new Error('Axolotl brightness must be 50% or 100%.');
    this.axolotlBrightness = value;
    this.updateAxolotlLight();
  }

  get companionMove() { return this.pearMove ?? this.axolotlMove; }

  beginPearMove(event, hitPoint) { this.beginCompanionMove('pear', event, hitPoint); }

  beginAxolotlMove(event, hitPoint) { this.beginCompanionMove('axolotl', event, hitPoint); }

  beginCompanionMove(lamp, event, hitPoint) {
    if (this[`${lamp}Move`]) return;
    this.setView('table');
    const motion = this[`${lamp}Motion`], origin = motion.position.clone();
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      this.camera.getWorldDirection(new THREE.Vector3()), hitPoint ?? origin.clone().add(motion.bounds.getCenter(new THREE.Vector3())));
    const point = event ? this.tablePoint(event, plane) : null;
    this[`${lamp}Move`] = {
      lamp,
      origin, pointerId: event?.pointerId, x: event?.clientX, y: event?.clientY, moved: false,
      offset: point ? origin.clone().sub(point) : new THREE.Vector3(), plane,
    };
    motion.pickUp();
    if (lamp === 'pear') {
      this.pear.setFaceLifted(true);
      this.updatePearContact();
    }
    this.canvas.style.cursor = 'grabbing';
    if (event) this.canvas.setPointerCapture(event.pointerId);
    this.canvas.focus({ preventScroll: true });
    this.changed = true;
    this.host.dispatchEvent(new CustomEvent(`${lamp}-change`));
  }

  beginConsoleMove(system, event, hitPoint) {
    if (!this.consoleMotions[system]) throw new Error('Unknown console.');
    if (this.mode !== 'table' || this.transition || this.consoleMove) return;
    this.finishPearMove(true);
    this.finishAxolotlMove(true);
    const motion = this.consoleMotions[system], origin = motion.position.clone();
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      this.camera.getWorldDirection(new THREE.Vector3()), hitPoint ?? origin);
    const point = event ? this.tablePoint(event, plane) : null;
    this.consoleMove = {
      system, origin,
      pointerId: event?.pointerId, x: event?.clientX, y: event?.clientY, moved: false,
      plane, offset: point ? origin.clone().sub(point) : new THREE.Vector3(),
    };
    motion.pickUp();
    if (event) this.canvas.setPointerCapture(event.pointerId);
    this.canvas.style.cursor = 'grabbing';
    this.canvas.focus({ preventScroll: true });
    this.host.dispatchEvent(new CustomEvent('console-move-change'));
  }

  consoleObstacles(system) {
    const other = system === 'gba' ? this.ds.root : this.model.root;
    return [other, this.lamp.root, this.axolotl.root, ...this.deskObjects].map(object => new THREE.Box3().setFromObject(object))
      .concat(this.pear.bounds.clone().translate(this.pear.root.position));
  }

  moveConsoleTo(point) {
    const move = this.consoleMove;
    if (!move) return false;
    const motion = this.consoleMotions[move.system];
    const position = point.clone().clamp(motion.workspace.min, motion.workspace.max);
    const candidate = motion.bounds.clone().translate(position).expandByScalar(.04);
    const occupied = this.consoleObstacles(move.system).some(box => candidate.intersectsBox(box));
    this.host.dataset.consolePlacement = occupied ? 'blocked' : 'clear';
    if (!occupied) {
      motion.moveTo(position, performance.now());
      this.consolePoses[move.system].position.copy(position);
      this.changed = true;
    } else motion.velocity.set(0, 0, 0);
    this.host.dispatchEvent(new CustomEvent('console-move-change'));
    return !occupied;
  }

  finishConsoleMove(cancelled = false, activate = false) {
    const move = this.consoleMove;
    if (!move) return;
    this.consoleMove = null;
    const motion = this.consoleMotions[move.system];
    if (cancelled || (activate && !move.moved)) motion.reset(move.origin);
    else motion.drop(performance.now(), { requirePaint: true });
    this.consolePoses[move.system].position.copy(motion.position);
    delete this.host.dataset.consolePlacement;
    if (move.pointerId !== undefined && this.canvas.hasPointerCapture(move.pointerId)) this.canvas.releasePointerCapture(move.pointerId);
    this.canvas.style.cursor = 'default';
    this.changed = this.dsReflectionsDirty = true;
    this.host.dispatchEvent(new CustomEvent('console-move-change'));
    if (!cancelled && activate && !move.moved) {
      if (move.system === this.console) this.setView('playing');
      else this.onConsole?.(move.system);
    }
  }

  resetConsolePositions() {
    this.finishConsoleMove(true);
    if (this.mode !== 'table' || this.transition) return;
    const companionBounds = [this.pearMotion, this.axolotlMotion].map(motion => motion.bounds.clone().translate(motion.position));
    if (['gba', 'ds'].some(system =>
      companionBounds.some(bounds => this.consoleMotions[system].bounds.clone().translate(this.consoleHomes[system]).intersectsBox(bounds)))) {
      throw new Error('The original console positions are occupied by a companion lamp. Move it before resetting the consoles.');
    }
    for (const system of ['gba', 'ds']) {
      this.consoleMotions[system].reset(this.consoleHomes[system]);
      this.consolePoses[system].position.copy(this.consoleHomes[system]);
    }
    this.changed = this.dsReflectionsDirty = true;
    this.host.dispatchEvent(new CustomEvent('console-move-change'));
  }

  movePearTo(point) { return this.moveCompanionTo('pear', point); }

  moveAxolotlTo(point) { return this.moveCompanionTo('axolotl', point); }

  moveCompanionTo(lamp, point) {
    const motion = this[`${lamp}Motion`];
    const position = point.clone().clamp(motion.workspace.min, motion.workspace.max);
    const candidate = motion.bounds.clone().translate(position);
    const occupied = this.companionObstacles(lamp).some(bounds =>
      candidate.max.x + .25 > bounds.min.x && candidate.min.x - .25 < bounds.max.x &&
      candidate.max.z + .25 > bounds.min.z && candidate.min.z - .25 < bounds.max.z &&
      candidate.max.y > bounds.min.y && position.y < bounds.max.y + .25);
    this.host.dataset[`${lamp}Placement`] = occupied ? 'blocked' : 'clear';
    if (!occupied) {
      motion.moveTo(position, performance.now());
      if (this[`${lamp}TablePosition`]) this[`${lamp}TablePosition`].copy(position);
      if (lamp === 'pear') this.updatePearContact();
      this.changed = true;
    }
    this.host.dispatchEvent(new CustomEvent(`${lamp}-change`));
    return !occupied;
  }

  finishPearMove(cancelled = false, toggle = false) { this.finishCompanionMove('pear', cancelled, toggle); }

  finishAxolotlMove(cancelled = false, toggle = false) { this.finishCompanionMove('axolotl', cancelled, toggle); }

  finishCompanionMove(lamp, cancelled = false, toggle = false) {
    const move = this[`${lamp}Move`];
    if (!move) return;
    const motion = this[`${lamp}Motion`];
    this[`${lamp}Move`] = null;
    if (cancelled || toggle) {
      motion.reset(move.origin);
      if (this[`${lamp}TablePosition`]) this[`${lamp}TablePosition`].copy(move.origin);
      if (lamp === 'pear') this.pear.resetLimbs();
    } else {
      motion.drop(performance.now(), { requirePaint: true });
    }
    if (lamp === 'pear') {
      this.pear.setFaceLifted(!motion.sleeping, { reset: cancelled || toggle });
      this.updatePearContact();
    }
    delete this.host.dataset[`${lamp}Placement`];
    if (move.pointerId !== undefined && this.canvas.hasPointerCapture(move.pointerId)) this.canvas.releasePointerCapture(move.pointerId);
    this.canvas.style.cursor = 'default';
    this.changed = this.dsReflectionsDirty = true;
    if (toggle && !cancelled) {
      if (lamp === 'pear') this.setPearEnabled(!this.pearOn);
      else this.setAxolotlEnabled(!this.axolotlOn);
    }
    this.host.dispatchEvent(new CustomEvent(`${lamp}-change`));
  }

  resetPearPosition() {
    this.finishPearMove(true);
    if (!this.movePearTo(pearHome)) throw new Error('The pear-boy home is occupied. Move the other lamp before resetting.');
    this.pearMotion.reset(pearHome);
    if (this.pearTablePosition) this.pearTablePosition.copy(pearHome);
    this.pear.setFaceLifted(false, { reset: true });
    this.pear.resetLimbs();
    this.updatePearContact();
    this.changed = this.dsReflectionsDirty = true;
  }

  resetAxolotlPosition() {
    this.finishAxolotlMove(true);
    if (!this.moveAxolotlTo(axolotlHome)) throw new Error('The axolotl home is occupied. Move the other lamp before resetting.');
    this.axolotlMotion.reset(axolotlHome);
    this.changed = this.dsReflectionsDirty = true;
  }

  pearObstacles() { return this.companionObstacles('pear'); }

  companionObstacles(lamp) {
    const roots = this.mode === 'table' && !this.transition ? [this.lamp.root] :
      [this.model.root, this.ds.root, this.lamp.root];
    return roots.map(object => new THREE.Box3().setFromObject(object)).concat(
      lamp === 'pear' ? new THREE.Box3().setFromObject(this.axolotl.root) :
        this.pear.bounds.clone().translate(this.pear.root.position));
  }

  resolveDeskClearance(focused = this.mode !== 'table' || !!this.transition) {
    const roots = [this.model.root, this.ds.root, this.pear.root, this.axolotl.root, ...this.deskObjects];
    const signature = () => [focused, this.ds.lid.rotation.x, !!this.cartridgeMotion,
      ...roots.flatMap(root => [...root.position.toArray(), ...root.quaternion.toArray()])].join(',');
    if (this.clearanceSignature === signature()) return true;
    const enteringFocus = focused && !this.clearanceFocused;
    const leavingFocus = !focused && this.clearanceFocused;
    const pearTablePosition = enteringFocus ? this.pear.root.position.clone() : this.pearTablePosition;
    const axolotlTablePosition = enteringFocus ? this.axolotl.root.position.clone() : this.axolotlTablePosition;
    const obstacles = [new THREE.Box3().setFromObject(this.lamp.root)];
    const pearBounds = this.pear.bounds.clone();
    this.pear.root.updateWorldMatrix(true, true);
    for (const child of this.pear.root.children) {
      if (child !== this.pear.contact) pearBounds.union(
        new THREE.Box3().setFromObject(child).translate(this.pear.root.position.clone().negate()));
    }
    const placements = [];
    let blocked;
    const reportBlocked = () => {
      if (this.clearanceBlocked !== blocked) this.onError(new Error(
        `No clear desk space for ${blocked === this.pear.root ? 'pear-boy' : blocked === this.axolotl.root ? 'axolotl' : blocked.userData.console ?? 'a cartridge'}. Move objects apart or reset their positions.`));
      this.clearanceBlocked = blocked;
      return false;
    };
    const place = (root, desired, workspace, motion, pear = false) => {
      const bounds = pear ? pearBounds : new THREE.Box3().setFromObject(root).translate(root.position.clone().negate());
      const position = nearestDeskPosition(bounds, desired, workspace, obstacles);
      if (!position) {
        blocked = root;
        return false;
      }
      placements.push({ root, position, motion, pear });
      obstacles.push(bounds.clone().translate(position));
      return true;
    };
    const placeConsole = system => {
      const root = system === 'gba' ? this.model.root : this.ds.root;
      const desired = focused || leavingFocus ? this.consolePoses[system].position : root.position;
      return place(root, desired, this.consoleMotions[system].workspace, this.consoleMotions[system]);
    };
    if (focused) {
      // The camera-facing console never moves to accommodate a lower-priority model.
      obstacles.push(new THREE.Box3().setFromObject(this.activeModel.root));
      if (!placeConsole(this.console === 'gba' ? 'ds' : 'gba')) return reportBlocked();
      if (!place(this.pear.root, this.pear.root.position, this.pearMotion.workspace, this.pearMotion, true)) return reportBlocked();
      if (!place(this.axolotl.root, this.axolotl.root.position, this.axolotlMotion.workspace, this.axolotlMotion)) return reportBlocked();
    } else {
      const position = this.pear.root.position.clone();
      if (leavingFocus) { position.x = pearTablePosition.x; position.z = pearTablePosition.z; }
      placements.push({ root: this.pear.root, position, motion: this.pearMotion, pear: true });
      obstacles.push(pearBounds.clone().translate(position));
      const axolotlPosition = this.axolotl.root.position.clone();
      if (leavingFocus) { axolotlPosition.x = axolotlTablePosition.x; axolotlPosition.z = axolotlTablePosition.z; }
      placements.push({ root: this.axolotl.root, position: axolotlPosition, motion: this.axolotlMotion });
      obstacles.push(this.axolotlMotion.bounds.clone().translate(axolotlPosition));
    }
    for (const object of this.deskObjects) {
      const bounds = new THREE.Box3().setFromObject(object).translate(object.position.clone().negate());
      const workspace = new THREE.Box3(
        new THREE.Vector3(-22 - bounds.min.x, object.position.y, -11.5 - bounds.min.z),
        new THREE.Vector3(24 - bounds.max.x, object.position.y, 9.5 - bounds.max.z));
      if (!place(object, this.deskPropHomes.get(object), workspace)) return reportBlocked();
    }
    if (!focused) {
      const count = placements.length, obstacleCount = obstacles.length;
      if (!['gba', 'ds'].every(placeConsole)) {
        placements.length = count;
        obstacles.length = obstacleCount;
        // Equal-priority consoles must not trap the wider model behind the first placement.
        if (!['ds', 'gba'].every(placeConsole)) return reportBlocked();
      }
    }
    for (const { root, position, motion, pear } of placements) {
      if (!root.position.equals(position)) {
        root.position.copy(position);
        if (motion) {
          motion.previous.copy(position);
          motion.velocity.x = motion.velocity.z = 0;
          if (!motion.held && position.y > motion.workspace.min.y) motion.sleeping = false;
        }
        if (pear) { this.pear.resetLimbs(); this.updatePearContact(); }
        this.changed = this.dsReflectionsDirty = true;
      }
      if (!focused && root.userData.console) this.consolePoses[root.userData.console].position.copy(position);
    }
    if (!this.initialDeskLayoutStored && !focused) {
      // Reset restores the first collision-free layout, not the overlapping seed positions.
      for (const system of ['gba', 'ds']) this.consoleHomes[system].copy(this.consolePoses[system].position);
      this.initialDeskLayoutStored = true;
    }
    this.pearTablePosition = focused ? pearTablePosition : null;
    this.axolotlTablePosition = focused ? axolotlTablePosition : null;
    this.clearanceFocused = focused;
    this.clearanceBlocked = null;
    this.clearanceSignature = signature();
    return true;
  }

  updatePearContact() {
    const height = this.pear.root.position.y;
    this.pear.contact.position.y = .012 - height;
    this.pear.contact.material.opacity = Math.max(.12, 1 - height / 20);
    this.pear.contact.scale.setScalar(1 + height * .04);
  }

  resize() {
    this.finishPearMove(true);
    this.finishAxolotlMove(true);
    this.finishConsoleMove(true);
    const { width, height } = this.host.getBoundingClientRect();
    if (!width || !height) return;
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.changed = true;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.updateCameraTargets();
    if (this.transition && this.mode !== 'table') this.transition.targetPosition = this.playTarget;
    if (!this.transition) {
      this.cameraMotion = null;
      this.camera.position.copy(this.cameraTarget);
      this.lookAt.copy(this.lookTarget);
      if (this.mode === 'playing') this.activeModel.root.position.copy(this.playTarget);
    }
    this.updateViewMatrices();
  }

  updateCameraTargets() {
    if (this.mode === 'table') {
      const scale = Math.max(1, 1.3 / this.camera.aspect);
      this.cameraTarget = new THREE.Vector3(2, 27, 42).multiplyScalar(scale);
      this.lookTarget = new THREE.Vector3(4.2, 4, -1.5);
    } else if (this.console === 'ds') {
      const tangent = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      const rotation = this.transition?.targetRotation ??
        (this.mode === 'playing' ? this.dsGameplayPose?.rotation ?? dsPlayQuaternion : this.ds.root.quaternion);
      const hinge = this.transition?.targetHinge ??
        (this.mode === 'playing' ? this.dsGameplayPose?.hinge ?? 0 : this.ds.lid.rotation.x);
      const bounds = this.dsPoseBounds(rotation, hinge);
      this.playTarget = dsPlayPosition.clone();
      const lift = Math.max(0, 2 - bounds.min.y);
      this.playTarget.y += lift;
      bounds.translate(new THREE.Vector3(0, lift, 0));
      const size = bounds.getSize(new THREE.Vector3());
      const phoneInspect = this.width < 600 && this.mode === 'inspecting';
      const top = phoneInspect ? 260 : 90, bottom = this.width < 600 ? 140 : 120;
      const distance = (Math.max(Math.max(12, size.x + 1.2) / this.camera.aspect, (size.y + .8) *
        this.height / Math.max(160, this.height - top - bottom)) / (2 * tangent) + size.z / 2) *
        this.zoom / (this.mode === 'playing' ? this.playZoom * 2 : 1);
      this.lookTarget = bounds.getCenter(new THREE.Vector3());
      this.lookTarget.y += (top - bottom) * tangent * distance / this.height;
      this.cameraTarget = this.lookTarget.clone().add(new THREE.Vector3(0, 0, distance));
    } else {
      const tangent = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      const padding = 180;
      const inserting = this.mode === 'playing' && !!this.cartridgeMotion;
      const closePlay = this.mode === 'playing' && !inserting;
      const lift = inserting ? 1.05 : 0;
      this.playTarget = playPosition.clone().add(new THREE.Vector3(0, inserting ? -.86 : 0, 0));
      const envelope = inserting ? 8.3 : closePlay ? 5.35 : 5.55;
      const envelopeWidth = closePlay ? 9.8 : 10.2;
      const ordinaryDistance = Math.max(envelopeWidth / this.camera.aspect, envelope *
        this.height / Math.max(160, this.height - padding)) / (2 * tangent);
      const distance = ordinaryDistance * this.zoom / (this.mode === 'playing' ? this.playZoom * 2 : 1);
      const framingOffset = closePlay ? -.12 : 0;
      this.cameraTarget = new THREE.Vector3(0, this.playTarget.y + .1 + lift + framingOffset, distance);
      this.lookTarget = this.playTarget.clone().add(new THREE.Vector3(0, lift + framingOffset, 0));
    }
  }

  insertCartridge(id, animate = true) {
    if (this.cartridgeId === id) return;
    this.cartridgeId = id;
    this.model.cartridge.visible = true;
    const moving = animate && !this.reducedMotion.matches;
    this.model.cartridge.position.y = moving ? 3.8 : 1.52;
    this.cartridgeMotion = moving ? { elapsed: 0, lastPaint: null } : null;
    this.host.dataset.cartridge = moving ? 'inserting' : 'seated';
    this.changed = true;
    this.reframeCartridge();
  }

  reframeCartridge() {
    if (this.mode !== 'playing' || this.console !== 'gba') return;
    this.updateCameraTargets();
    if (this.transition) this.transition.targetPosition = this.playTarget;
    this.cameraMotion = {
      started: performance.now(), camera: this.camera.position.clone(), look: this.lookAt.clone(),
      position: this.model.root.position.clone(), targetPosition: this.playTarget.clone(),
    };
  }

  setZoom(value) {
    this.zoom = THREE.MathUtils.clamp(value, .65, 1.65);
    this.updateCameraTargets();
    this.camera.position.copy(this.cameraTarget);
    if (this.console === 'ds') this.lookAt.copy(this.lookTarget);
    this.updateViewMatrices();
  }

  setPlayZoom(value) {
    this.playZoom = THREE.MathUtils.clamp(value, .5, 1);
    if (this.mode !== 'playing') return;
    this.updateCameraTargets();
    if (!this.transition && !this.cameraMotion) {
      this.camera.position.copy(this.cameraTarget);
      if (this.console === 'ds') this.lookAt.copy(this.lookTarget);
      this.updateViewMatrices();
    }
    this.changed = true;
  }

  setView(mode) {
    this.finishPearMove(true);
    this.finishAxolotlMove(true);
    this.finishConsoleMove(true);
    if (!['table', 'playing', 'inspecting'].includes(mode)) throw new Error('Unknown handheld view.');
    if (mode === this.mode && !this.transition) return;
    this.changed = true;
    this.drag = null;
    this.inspectionPointers.clear();
    this.pinch = null;
    const deskTransition = this.console === 'ds' && (mode === 'table' || this.mode === 'table');
    this.mode = mode;
    this.dsReflectionsDirty = true;
    this.cameraMotion = null;
    this.zoom = 1;
    this.transition = {
      started: performance.now(), elapsed: 0, lastPaint: null, duration: this.reducedMotion.matches ? 0 : 850,
      deskTransition,
      position: this.activeModel.root.position.clone(), rotation: this.activeModel.root.quaternion.clone(),
      camera: this.camera.position.clone(), look: this.lookAt.clone(),
      targetRotation: mode === 'table' ? this.consolePoses[this.console].rotation :
        (this.console === 'ds' ? (mode === 'inspecting' ? this.ds.root.quaternion.clone() :
          this.dsGameplayPose?.rotation ?? dsPlayQuaternion) : playQuaternion),
      hinge: this.ds.lid.rotation.x,
      targetHinge: mode === 'table' ? dsTableHinge : mode === 'inspecting' ? this.ds.lid.rotation.x :
        this.dsGameplayPose?.hinge ?? 0,
    };
    this.updateCameraTargets();
    this.transition.targetPosition = mode === 'table' ? this.consolePoses[this.console].position.clone() : this.playTarget;
    this.host.dataset.view = 'moving';
    this.onView(mode, true);
    this.canvas.focus({ preventScroll: true });
  }

  setPower(running) {
    this.model.led.material.color.set(running ? '#186f32' : '#24382b');
    this.model.led.material.emissive.set(running ? '#00b800' : '#000000');
    this.model.led.material.emissiveIntensity = running ? 80 * .018 / this.renderer.toneMappingExposure : 0;
    const power = this.model.controls.get('power').mesh;
    const x = running ? .1 : -.1;
    if (power.position.x !== x) this.changed = true;
    power.position.x = x;
  }

  setLamp(enabled) {
    this.dsReflectionsDirty = true;
    this.changed = this.lightingChanged = true;
    this.lampOn = enabled;
    // Keep shader light counts stable instead of compiling a new scene per switch.
    for (const light of [this.lamp.light, this.lamp.diffuse, this.lamp.underShade, this.lamp.bounce]) {
      light.userData.enabledIntensity ??= light.intensity;
      light.intensity = enabled ? light.userData.enabledIntensity : 0;
    }
    this.lamp.diffuser.material.emissiveIntensity = enabled ? 80 : 0;
    this.lamp.shade.material.emissiveIntensity = enabled ? 60 : 0;
  }

  setRoomLights(enabled) {
    this.dsReflectionsDirty = true;
    this.changed = this.lightingChanged = true;
    this.roomLightsOn = enabled;
    for (const light of this.roomLighting.children) {
      light.userData.enabledIntensity ??= light.intensity;
      light.intensity = enabled ? light.userData.enabledIntensity : 0;
    }
    this.scene.background.set(enabled ? '#201a16' : '#000000');
  }

  updateDsReflections() {
    const models = [this.model.root, this.ds.root];
    const visibility = models.map(model => model.visible);
    const toneMapping = this.renderer.toneMapping;
    try {
      for (const model of models) model.visible = false;
      this.ds.root.getWorldPosition(this.dsReflectionCamera.position);
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.renderer.shadowMap.needsUpdate = true;
      this.dsReflectionCamera.update(this.renderer, this.scene);
      const reflection = this.dsReflectionFilter.fromCubemap(this.dsReflectionCube.texture);
      for (const material of this.dsReflectiveMaterials) {
        material.envMap = reflection.texture;
        material.needsUpdate = true;
      }
      this.dsReflection?.dispose();
      this.dsReflection = reflection;
      this.dsReflectionsDirty = false;
    } finally {
      for (const [index, model] of models.entries()) model.visible = visibility[index];
      this.renderer.toneMapping = toneMapping;
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  setControl(action, pressed) {
    if (pressed) this.pressed.add(action); else this.pressed.delete(action);
  }

  showPowerOff() {
    this.source?.removeEventListener('bba-frame', this.onNativeFrame);
    this.source = null;
    this.screenIllumination.clear();
    this.setDisplay(new THREE.MeshPhysicalMaterial({
      color: '#101713', roughness: .24, clearcoat: 1, clearcoatRoughness: .22,
    }));
  }

  setDisplay(material) {
    this.changed = true;
    const previous = this.model.screen.material;
    this.model.screen.material = material;
    previous.map?.dispose();
    previous.dispose();
  }

  setScreenCurve(curved) {
    if (this.screenCurved === curved) return;
    const geometries = createLcdGeometries(curved);
    for (const name of ['screen', 'recess']) {
      this.model[name].geometry.dispose();
      this.model[name].geometry = geometries[name];
    }
    this.screenCurved = curved;
    this.changed = true;
  }

  setScreen(canvas) {
    this.source?.removeEventListener('bba-frame', this.onNativeFrame);
    this.source = canvas;
    canvas.addEventListener('bba-frame', this.onNativeFrame);
    this.lastGbaFrame = undefined;
    this.screenIllumination.clear();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    this.setDisplay(new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  }

  showStatus(title, detail) {
    this.source?.removeEventListener('bba-frame', this.onNativeFrame);
    this.source = null;
    this.screenIllumination.clear();
    const map = canvasTexture(720, 480, (context, width, height) => {
      context.fillStyle = '#100a20';
      context.fillRect(0, 0, width, height);
      context.fillStyle = '#c9b4ec';
      context.textAlign = 'center';
      context.drawImage(brandImage, 38, 90, width - 76, (width - 76) * brandImage.height / brandImage.width);
      context.font = 'bold 22px monospace';
      context.fillText(title, width / 2, 324, width - 40);
      context.font = '16px monospace';
      context.fillText(detail, width / 2, 367, width - 40);
      drawLcdCrt(context);
    });
    this.setDisplay(new THREE.MeshBasicMaterial({ map, toneMapped: false }));
  }

  project(object) {
    const point = object.getWorldPosition(new THREE.Vector3()).project(this.camera);
    return { x: (point.x + 1) * this.width / 2, y: (1 - point.y) * this.height / 2 };
  }

  fenceRoomPaint(time) {
    if (!this.paintSyncAvailable) return;
    const gl = this.renderer.getContext();
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (sync) {
      this.paintFences.push({ sync, submitted: time });
      this.paintFence = sync;
      gl.flush();
    }
    else if (!gl.isContextLost()) this.failRoomPaint();
  }

  failRoomPaint() {
    if (!this.paintSyncFailed) {
      this.paintSyncFailed = true;
      this.onError(new Error('Room GPU synchronization failed. The game is retained; reload to retry rendering.'));
    }
  }

  render(time) {
    time = Math.max(time, this.lastRender ?? time);
    if (document.fullscreenElement?.id === 'screen-focus') {
      this.lastRender = time;
      this.renderedLastFrame = false;
      return;
    }
    const gl = this.renderer.getContext();
    if (gl.isContextLost()) {
      this.paintFences.length = 0;
      this.paintFence = null;
      this.lastRender = time;
      this.dsController?.paintScreens();
      return;
    }
    const delta = Math.max(0, (time - (this.lastRender ?? time - 16.67)) / 1000);
    this.lastRender = time;
    let completed = false, elapsed = 0;
    for (const fence of this.paintFences) {
      const status = gl.clientWaitSync(fence.sync, 0, 0);
      if (status === gl.TIMEOUT_EXPIRED) break;
      gl.deleteSync(fence.sync);
      if (status === gl.WAIT_FAILED) this.failRoomPaint();
      else elapsed = Math.max(elapsed, time - fence.submitted);
      completed = true;
      fence.completed = true;
    }
    this.paintFences = this.paintFences.filter(fence => !fence.completed);
    this.paintFence = this.paintFences.at(-1)?.sync ?? null;
    if (completed) {
      const recoveryLimit = this.mode === 'playing' && !this.transition && !this.cartridgeMotion && !this.gameShelves.motion ? 1000 : 200;
      this.nextPaint = time + (elapsed > 100 ? Math.min(recoveryLimit, elapsed * 2) : 0);
    } else if (!this.paintFence && this.renderedLastFrame) {
      const recoveryLimit = this.mode === 'playing' && !this.transition && !this.cartridgeMotion ? 1000 : 200;
      this.nextPaint = time + (delta > .05 ? Math.min(recoveryLimit, delta * 2000) : 0);
    }
    this.renderedLastFrame = false;
    // Two in-flight frames avoid a fence roundtrip halving FPS, without an unbounded GPU queue.
    const paintDue = this.paintFences.length < 2 && !this.paintSyncFailed && (this.lightingChanged || time >= (this.nextPaint ?? 0)) &&
      !this.nativeBusy && !document.querySelector('dialog[open]');
    const cartridgeMotion = this.cartridgeMotion;
    const cartridgeElapsed = cartridgeMotion ? nextCartridgeElapsed(cartridgeMotion, time, paintDue) : 0;
    const transition = this.transition;
    const transitionElapsed = transition ? nextTransitionElapsed(transition, time, paintDue) : 0;
    const exposure = this.lampOn || this.roomLightsOn || this.pearOn || this.axolotlOn ? .018 : .45;
    this.renderer.toneMappingExposure = THREE.MathUtils.damp(
      this.renderer.toneMappingExposure, exposure, 4, delta);
    const adapting = Math.abs(this.renderer.toneMappingExposure - exposure) > .00001;
    if (!adapting) this.renderer.toneMappingExposure = exposure;
    // Keep dark-room exposure adaptation from bleaching the green indicator.
    if (this.model.led.material.emissiveIntensity > 0) {
      this.model.led.material.emissiveIntensity = 80 * .018 / this.renderer.toneMappingExposure;
    }
    // Plastic fill follows room lighting, leaving dark controls to actual LCD spill.
    for (const material of this.ds.accentMaterials) {
      if (exposure === .018) material.emissive.copy(material.color);
      else material.emissive.set(0);
      material.emissiveIntensity = 4 * .018 / this.renderer.toneMappingExposure;
    }
    if (this.cartridgeMotion) {
      const fraction = THREE.MathUtils.clamp(
        (cartridgeElapsed - cartridgeFramingDuration) / cartridgeSlideDuration, 0, 1);
      const ease = fraction * fraction * (3 - 2 * fraction);
      const y = THREE.MathUtils.lerp(3.8, 1.52, ease);
      this.changed ||= this.model.cartridge.position.y !== y;
      this.model.cartridge.position.y = y;
    }
    if (transition) {
      const fraction = transition.duration ? transitionElapsed / transition.duration : 1;
      const ease = fraction * fraction * (3 - 2 * fraction);
      this.activeModel.root.position.lerpVectors(transition.position, transition.targetPosition, ease);
      if (transition.deskTransition) {
        const sideways = this.mode === 'table' ? 1 - THREE.MathUtils.smoothstep(1 - ease, .2, 1) :
          THREE.MathUtils.smoothstep(ease, .2, 1);
        this.ds.root.position.x = THREE.MathUtils.lerp(transition.position.x, transition.targetPosition.x, sideways);
        this.ds.root.position.y += Math.sin(Math.PI * ease) * 3.5;
      }
      this.activeModel.root.quaternion.slerpQuaternions(transition.rotation, transition.targetRotation, ease);
      if (this.console === 'ds') this.ds.lid.rotation.x = THREE.MathUtils.lerp(transition.hinge, transition.targetHinge, ease);
      this.camera.position.lerpVectors(transition.camera, this.cameraTarget, ease);
      this.lookAt.lerpVectors(transition.look, this.lookTarget, ease);
      if (fraction === 1) {
        this.activeModel.root.position.copy(transition.targetPosition);
        this.activeModel.root.quaternion.copy(transition.targetRotation);
      }
      this.changed = true;
    } else {
      this.host.dataset.view = this.mode;
      if (this.cameraMotion) {
        const elapsed = this.cartridgeMotion ? cartridgeElapsed : time - this.cameraMotion.started;
        const fraction = this.reducedMotion.matches ? 1 : Math.min(1, elapsed / cartridgeFramingDuration);
        const ease = fraction * fraction * (3 - 2 * fraction);
        this.camera.position.lerpVectors(this.cameraMotion.camera, this.cameraTarget, ease);
        this.lookAt.lerpVectors(this.cameraMotion.look, this.lookTarget, ease);
        this.model.root.position.lerpVectors(this.cameraMotion.position, this.cameraMotion.targetPosition, ease);
        if (fraction === 1) this.cameraMotion = null;
      }
    }
    this.camera.lookAt(this.lookAt);
    this.camera.updateWorldMatrix(true, false);
    let buttonsMoving = false;
    for (const { mesh, ids } of this.controlGroups) {
      const motion = mesh.userData.motion;
      const target = ids.some((id) => this.pressed.has(id)) ? 1 : 0;
      const response = target ? 50 : 80;
      const previous = motion.press;
      motion.press = THREE.MathUtils.damp(motion.press, target, response, delta);
      if (Math.abs(motion.press - target) < .00001) motion.press = target;
      buttonsMoving ||= motion.press !== previous;
      mesh.position.copy(motion.restPosition).addScaledVector(motion.travel, motion.press);
      if (ids.includes('up')) {
        const x = Number(this.pressed.has('down')) - Number(this.pressed.has('up'));
        const y = Number(this.pressed.has('right')) - Number(this.pressed.has('left'));
        const pitch = motion.pitch, yaw = motion.yaw;
        motion.pitch = THREE.MathUtils.damp(motion.pitch, x * .1, response, delta);
        motion.yaw = THREE.MathUtils.damp(motion.yaw, y * .1, response, delta);
        if (Math.abs(motion.pitch - x * .1) < .00001) motion.pitch = x * .1;
        if (Math.abs(motion.yaw - y * .1) < .00001) motion.yaw = y * .1;
        buttonsMoving ||= motion.pitch !== pitch || motion.yaw !== yaw;
        mesh.rotation.set(motion.pitch, motion.yaw, 0);
      } else {
        mesh.quaternion.copy(motion.restQuaternion);
        if (ids.includes('l') || ids.includes('r')) mesh.rotateX(-motion.press * .075);
      }
    }
    let consolesMoving = false;
    for (const system of ['gba', 'ds']) {
      if (this.mode !== 'table' || this.transition) continue;
      const motion = this.consoleMotions[system];
      if (motion.update(delta, motion.held || motion.sleeping ? [] : this.consoleObstacles(system))) {
        this.consolePoses[system].position.copy(motion.position);
        consolesMoving = true;
        if (motion.sleeping) this.dsReflectionsDirty = true;
      }
    }
    const bodyMoving = this.pearMotion.update(delta,
      this.pearMotion.held || this.pearMotion.sleeping ? [] : this.pearObstacles());
    const axolotlMoving = this.axolotlMotion.update(delta,
      this.axolotlMotion.held || this.axolotlMotion.sleeping ? [] : this.companionObstacles('axolotl'));
    if (axolotlMoving && this.axolotlMotion.sleeping) this.dsReflectionsDirty = true;
    if (bodyMoving) {
      this.updatePearContact();
      if (this.pearMotion.sleeping) this.dsReflectionsDirty = true;
    }
    const frightened = !!this.pearMove || !this.pearMotion.sleeping;
    if (this.pear.face.lifted !== frightened) this.pear.setFaceLifted(frightened);
    if (this.pearMotion.impactSpeed) this.pear.reactToImpact(this.pearMotion.impactSpeed);
    const limbsMoving = this.pear.updateLimbs(delta, this.reducedMotion.matches);
    this.pearGaze.set(0, 0);
    if (this.pearCursor) {
      const bounds = this.canvas.getBoundingClientRect();
      const facePoint = this.project(this.pear.face.anchor);
      this.pearGaze.set(
        THREE.MathUtils.clamp((this.pearCursor.x - bounds.left - facePoint.x) / (this.width * .2), -1, 1),
        THREE.MathUtils.clamp((facePoint.y - this.pearCursor.y + bounds.top) / (this.height * .2), -1, 1));
    }
    const faceMoving = this.pear.updateFace(delta, this.pearGaze, this.reducedMotion.matches);
    this.changed ||= buttonsMoving || bodyMoving || limbsMoving || faceMoving || consolesMoving || axolotlMoving;
    this.dsController?.paintStylus();
    // Recovery and modal tools leave the native core running without room paints.
    if (!paintDue) return;
    this.dsController?.paintScreens();
    this.gameShelves.paint(time);
    const gbaFrame = this.source?.bbaPaused && this.console === 'gba' ? undefined : this.source?.bbaFrame;
    const gbaFrameChanged = !!this.source && (gbaFrame === undefined || gbaFrame !== this.lastGbaFrame);
    const dsFrameChanged = this.dsController?.screenVersion !== this.lastDsScreenVersion;
    if (gbaFrameChanged) this.model.screen.material.map.needsUpdate = true;
    const lightDelta = Math.max(0, (time - (this.lastPaint ?? time - 16.67)) / 1000);
    this.dsController?.paint(time, lightDelta);
    if (!this.screenIllumination.failed) {
      try { this.screenIllumination.update(this.source ?? this.model.screen.material.map?.image, time, lightDelta, !!this.source); }
      catch (error) {
        this.screenIllumination.clear();
        this.screenIllumination.failed = true;
        this.onError(new Error(`LCD light sampling failed: ${error.message}. The game is retained; reload to retry lighting.`));
      }
    }
    for (const [index, illumination] of this.dsScreenIllumination.entries()) {
      if (illumination.failed) continue;
      const source = this.dsController?.powered ? this.ds.screens[index].material.map?.image : null;
      if (!source) {
        illumination.clear();
        illumination.light.visible = illumination.controlSpill.visible = false;
        continue;
      }
      illumination.light.visible = illumination.controlSpill.visible = true;
      try { illumination.update(source, time, lightDelta, !!this.dsController.source); }
      catch (error) {
        illumination.clear();
        illumination.failed = true;
        this.onError(new Error(`DS LCD ${index + 1} light sampling failed: ${error.message}. The game is retained; reload to retry lighting.`));
      }
    }
    if (limbsMoving || this.cartridgeMotion || this.dsController?.inserting) this.clearanceSignature = null;
    if (!this.resolveDeskClearance(this.mode !== 'table' || !!transition && transitionElapsed < transition.duration)) return;
    const activeRoot = this.activeModel.root;
    const poseChanged = this.lastModel !== activeRoot || !this.lastPosition?.equals(activeRoot.position) ||
      !this.lastRotation?.equals(activeRoot.quaternion) || !this.lastCamera?.equals(this.camera.position);
    const cameraChanged = !this.lastCameraMatrix?.equals(this.camera.matrixWorldInverse) ||
      !this.lastCameraProjection?.equals(this.camera.projectionMatrix);
    const viewportChanged = this.width !== this.lastPaintWidth || this.height !== this.lastPaintHeight ||
      this.canvas.width !== this.lastPaintBufferWidth || this.canvas.height !== this.lastPaintBufferHeight;
    const lightChanged = [this.screenIllumination, ...this.dsScreenIllumination].some(light => light.changed);
    if (!gbaFrameChanged && !dsFrameChanged && !this.dsController?.inserting && !this.cartridgeMotion && !this.changed && !this.dsReflectionsDirty && !poseChanged && !buttonsMoving &&
        !adapting && !cameraChanged && !viewportChanged && !lightChanged) return;
    this.renderer.shadowMap.needsUpdate ||= !!this.changed || poseChanged || buttonsMoving;
    // Sample the actual room once per settled pose/light change, only for DS paint.
    const reflectionsChanged = this.dsReflectionsDirty;
    if (this.dsReflectionsDirty && !this.lightingChanged && !this.transition && !this.gameShelves.motion && !this.drag && !this.pinch && !this.companionMove && !this.consoleMove &&
        !consolesMoving && this.pearMotion.sleeping && this.axolotlMotion.sleeping) this.updateDsReflections();
    const fullPaint = this.changed || poseChanged || cameraChanged || adapting || lightChanged ||
      this.lightingChanged || reflectionsChanged || this.renderer.shadowMap.needsUpdate || !!this.transition || !!this.cartridgeMotion ||
      !!this.dsController?.inserting || viewportChanged;
    const screens = [
      ...(gbaFrameChanged ? [this.model.screen] : []),
      ...(dsFrameChanged && this.dsController?.source ? this.ds.screens : []),
    ];
    const scissor = fullPaint ? null : lcdPaintBounds(screens, this.camera, this.width, this.height);
    const culled = [];
    if (scissor) {
      // Cull with the cropped frustum without changing pixel rasterization.
      const camera = (this.screenPaintCamera ??= this.camera.clone()).copy(this.camera);
      camera.setViewOffset(this.width, this.height, scissor.x, this.height - scissor.y - scissor.height, scissor.width, scissor.height);
      const matrix = (this.screenPaintMatrix ??= new THREE.Matrix4()).multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const frustum = (this.screenPaintFrustum ??= new THREE.Frustum()).setFromProjectionMatrix(matrix);
      this.scene.traverseVisible(object => {
        if (object.isMesh && object.frustumCulled && !frustum.intersectsObject(object)) culled.push([object, object.layers.mask]);
      });
    }
    const updateWorldMatrices = this.scene.matrixWorldAutoUpdate;
    try {
      if (scissor) {
        for (const [object] of culled) object.layers.disableAll();
        this.renderer.setScissor(scissor.x, scissor.y, scissor.width, scissor.height);
        this.renderer.setScissorTest(true);
        this.scene.matrixWorldAutoUpdate = false;
      }
      this.renderer.render(this.scene, this.camera);
      if (gbaFrameChanged && this.source && !this.source.bbaPaused) this.displayFrames.gba++;
      if (dsFrameChanged && this.dsController?.source && !this.dsController.source.bbaPaused) this.displayFrames.ds++;
    }
    finally {
      for (const [object, mask] of culled) object.layers.mask = mask;
      this.scene.matrixWorldAutoUpdate = updateWorldMatrices;
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, this.width, this.height);
    }
    this.gameShelves.acknowledgePaint(time);
    this.pear.acknowledgeFacePaint();
    this.lightingChanged = false;
    this.pearMotion.acknowledgePaint();
    this.axolotlMotion.acknowledgePaint();
    for (const motion of Object.values(this.consoleMotions)) motion.acknowledgePaint();
    // Poll completion without blocking and retain backpressure when both frames are pending.
    this.fenceRoomPaint(time);
    this.paintSubmitted = time;
    if (transition) {
      transition.elapsed = transitionElapsed;
      transition.lastPaint = time;
      if (transitionElapsed === transition.duration) {
        this.transition = null;
        this.host.dataset.view = this.mode;
        this.onView(this.mode, false);
      }
    }
    if (cartridgeMotion) {
      cartridgeMotion.elapsed = cartridgeElapsed;
      cartridgeMotion.lastPaint = time;
      if (cartridgeElapsed === cartridgeFramingDuration + cartridgeSlideDuration) {
        this.cartridgeMotion = null;
        this.host.dataset.cartridge = 'seated';
        this.reframeCartridge();
      }
    }
    this.lastPaint = time;
    this.lastGbaFrame = gbaFrame;
    this.lastDsScreenVersion = this.dsController?.screenVersion;
    (this.lastCameraMatrix ??= new THREE.Matrix4()).copy(this.camera.matrixWorldInverse);
    (this.lastCameraProjection ??= new THREE.Matrix4()).copy(this.camera.projectionMatrix);
    this.lastPaintWidth = this.width;
    this.lastPaintHeight = this.height;
    this.lastPaintBufferWidth = this.canvas.width;
    this.lastPaintBufferHeight = this.canvas.height;
    this.renderedLastFrame = true;
    this.lastModel = activeRoot;
    this.lastPosition = activeRoot.position.clone();
    this.lastRotation = activeRoot.quaternion.clone();
    this.lastCamera = this.camera.position.clone();
    this.changed = false;
    for (const [id, control] of this.model.controls) {
      const button = id === 'power' ? document.getElementById('hardware-power') : document.querySelector(`[data-control="${id}"]`);
      if (!button) continue;
      button.hidden = this.console !== 'gba' || this.mode !== 'playing' || !!this.transition;
      if (button.hidden) continue;
      const point = this.project(control.anchor);
      const distance = this.camera.position.distanceTo(control.anchor.getWorldPosition(new THREE.Vector3()));
      const scale = this.height / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * distance);
      button.style.left = `${point.x}px`;
      button.style.top = `${point.y}px`;
      const minimum = id === 'power' ? 44 : 14;
      button.style.width = `${Math.max(minimum, control.width * scale)}px`;
      button.style.height = `${Math.max(minimum, control.height * scale)}px`;
    }
    this.dsController?.projectControls();
  }

  dispose() {
    this.source?.removeEventListener('bba-frame', this.onNativeFrame);
    window.removeEventListener('blur', this.cancelPearOnBlur);
    window.removeEventListener('pointermove', this.trackPearCursor);
    document.removeEventListener('pointerleave', this.clearPearCursor);
    window.removeEventListener('blur', this.clearPearCursor);
    this.renderer.setAnimationLoop(null);
    this.canvas.removeEventListener('webglcontextrestored', this.restoreRoomGpu);
    for (const { sync } of this.paintFences) this.renderer.getContext().deleteSync(sync);
    this.screenIllumination.dispose();
    for (const illumination of this.dsScreenIllumination) illumination.dispose();
    this.observer.disconnect();
    this.dsReflection?.dispose();
    this.dsReflectionCube.dispose();
    this.dsReflectionFilter.dispose();
    for (const material of this.dsReflectiveMaterials) material.bumpMap?.dispose();
    this.scene.traverse((object) => {
      object.geometry?.dispose();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (material) { material.map?.dispose(); material.dispose(); }
      }
    });
    this.renderer.dispose();
  }
}
