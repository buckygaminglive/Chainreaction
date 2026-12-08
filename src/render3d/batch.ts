/**
 * Draws many copies of the same mesh in one call, without changing the code
 * that animates them.
 *
 * The board is hundreds of small identical meshes — an orb per orb, a tile, a
 * glow and a ring per cell — and every one of them was its own draw call, twice
 * over for the orbs (they cast shadows). On a full large board that was over
 * 800 calls a frame, which is what made a phone's frame rate sag as the board
 * filled up.
 *
 * Every one of those meshes is still created, parented, tweened, hidden and
 * shown exactly as before. They just aren't drawn: once a frame, before the
 * render, `sync` walks the visible ones, moves them onto a layer the camera
 * doesn't see, and copies their world matrices (and, for glows, their colour
 * and opacity) into one InstancedMesh per geometry and material.
 */
import {
  type BufferGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  type Mesh,
  MeshBasicMaterial,
  type Object3D,
} from 'three';

/** The layer batched meshes are moved to. The camera and the shadow pass only
 *  draw layer 0, so a batched mesh is never drawn twice. Anything that has to
 *  raycast against one must enable this layer. */
export const PROXY_LAYER = 1;

/**
 * Gives a built-in material a per-instance opacity, read from an
 * `instanceAlpha` attribute. A glow fading on one cell must not fade every
 * cell, and material opacity is shared by the whole instanced mesh.
 */
export function withInstanceAlpha<T extends Material>(m: T): T {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float instanceAlpha;\nvarying float vInstanceAlpha;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInstanceAlpha = instanceAlpha;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vInstanceAlpha;')
      .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.a *= vInstanceAlpha;');
  };
  m.customProgramCacheKey = () => 'instanceAlpha';
  return m;
}

interface InstanceOpts {
  /** A per-instance opacity (see withInstanceAlpha). */
  alpha?: boolean;
  /** A per-instance colour. */
  color?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  renderOrder?: number;
  /** Only ever drawn into the shadow map (see ProxyBatcher.add). */
  shadowOnly?: boolean;
}

/** Draws nothing on screen: the main pass sees no instances. The shadow pass
 *  never calls onBeforeRender, so it draws them all; the next frame's commit
 *  puts the count back. Three skips an instanced draw of zero instances. */
function hideFromScreen(this: InstancedMesh) {
  this.count = 0;
}

/** An instanced mesh that grows when it runs out of room. */
export class GrowingInstances {
  mesh: InstancedMesh;
  alpha: InstancedBufferAttribute | null = null;
  n = 0;
  private cap: number;

  private geometry: BufferGeometry;
  private parent: Object3D;
  private material: Material;
  private opts: InstanceOpts;

  constructor(parent: Object3D, geometry: BufferGeometry, material: Material, opts: InstanceOpts = {}, cap = 64) {
    this.parent = parent;
    this.material = material;
    this.opts = opts;
    this.cap = cap;
    // A per-instance opacity is an attribute on the geometry, so a batch that
    // has one draws from its own copy rather than adding to a shared one.
    this.geometry = opts.alpha ? geometry.clone() : geometry;
    this.mesh = this.make();
  }

  private make(): InstancedMesh {
    const m = new InstancedMesh(this.geometry, this.material, this.cap);
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    if (this.opts.color) {
      m.instanceColor = new InstancedBufferAttribute(new Float32Array(this.cap * 3), 3);
      m.instanceColor.setUsage(DynamicDrawUsage);
    }
    if (this.opts.alpha) {
      this.alpha = new InstancedBufferAttribute(new Float32Array(this.cap), 1);
      this.alpha.setUsage(DynamicDrawUsage);
      this.geometry.setAttribute('instanceAlpha', this.alpha);
    }
    m.count = 0;
    m.visible = false;
    // Instances span the whole board; one bounding volume round the origin
    // would cull them wrongly.
    m.frustumCulled = false;
    m.castShadow = this.opts.castShadow ?? false;
    m.receiveShadow = this.opts.receiveShadow ?? false;
    m.renderOrder = this.opts.renderOrder ?? 0;
    if (this.opts.shadowOnly) {
      m.castShadow = true;
      m.receiveShadow = false;
      m.onBeforeRender = hideFromScreen;
    }
    this.parent.add(m);
    return m;
  }

  /** Room for one more; doubles the buffers when full. Returns the index. */
  next(): number {
    if (this.n >= this.cap) {
      const old = this.mesh;
      const oldAlpha = this.alpha;
      this.cap *= 2;
      this.mesh = this.make();
      this.mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      if (old.instanceColor && this.mesh.instanceColor) this.mesh.instanceColor.array.set(old.instanceColor.array);
      if (oldAlpha && this.alpha) this.alpha.array.set(oldAlpha.array);
      this.parent.remove(old);
      old.dispose();
    }
    return this.n++;
  }

  /** Publishes this frame's instances. */
  commit() {
    const m = this.mesh;
    m.count = this.n;
    m.visible = this.n > 0;
    if (this.n === 0) return;
    m.instanceMatrix.clearUpdateRanges();
    m.instanceMatrix.addUpdateRange(0, this.n * 16);
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) {
      m.instanceColor.clearUpdateRanges();
      m.instanceColor.addUpdateRange(0, this.n * 3);
      m.instanceColor.needsUpdate = true;
    }
    if (this.alpha) {
      this.alpha.clearUpdateRanges();
      this.alpha.addUpdateRange(0, this.n);
      this.alpha.needsUpdate = true;
    }
  }

  dispose() {
    this.parent.remove(this.mesh);
    this.mesh.dispose();
    if (this.opts.alpha) this.geometry.dispose();
  }
}

interface Kind {
  /** Draw with this material, taking each mesh's colour and opacity from its
   *  own material. Without it, meshes sharing a material share an instance
   *  set drawn with that material. */
  tint?: MeshBasicMaterial;
  byMaterial: Map<Material, { set: GrowingInstances; idle: number }>;
  tinted: { set: GrowingInstances; idle: number } | null;
  /** A coarser stand-in drawn only into the shadow map, for every mesh of
   *  this kind that casts a shadow; the batches drawn on screen then cast
   *  none. One set for all materials: a shadow has no colour. */
  shadowGeo?: BufferGeometry;
  shadow: GrowingInstances | null;
}

export class ProxyBatcher {
  private kinds = new Map<BufferGeometry, Kind>();
  readonly group = new Group();
  private scratch = new Color();
  private shadowMat = new MeshBasicMaterial();

  constructor(scene: Object3D) {
    this.group.name = 'batches';
    // The batches carry world matrices, so they sit at the scene's origin.
    scene.add(this.group);
  }

  /** Batches every visible mesh using this geometry from now on. With
   *  `shadowGeometry`, their shadows are drawn with that instead. */
  add(geometry: BufferGeometry, tint?: MeshBasicMaterial, shadowGeometry?: BufferGeometry) {
    this.forget(geometry);
    this.kinds.set(geometry, {
      tint: tint ? withInstanceAlpha(tint) : undefined,
      byMaterial: new Map(),
      tinted: null,
      shadowGeo: shadowGeometry,
      shadow: null,
    });
  }

  /** Stops batching a geometry (it is about to be disposed). */
  forget(geometry: BufferGeometry) {
    const k = this.kinds.get(geometry);
    if (!k) return;
    for (const b of k.byMaterial.values()) b.set.dispose();
    k.tinted?.set.dispose();
    k.tint?.dispose();
    k.shadow?.dispose();
    this.kinds.delete(geometry);
  }

  /** Copies the visible meshes under `roots` into their batches. Call after
   *  the scene's world matrices are up to date. */
  sync(roots: Object3D[]) {
    for (const k of this.kinds.values()) {
      for (const b of k.byMaterial.values()) b.set.n = 0;
      if (k.tinted) k.tinted.set.n = 0;
      if (k.shadow) k.shadow.n = 0;
    }
    for (const root of roots) root.traverseVisible(this.visit);
    for (const k of this.kinds.values()) {
      for (const [mat, b] of k.byMaterial) {
        b.set.commit();
        // A material nobody has used for a few seconds (an orb style that was
        // rebuilt, a player who left) is let go.
        b.idle = b.set.n ? 0 : b.idle + 1;
        if (b.idle > 240) {
          b.set.dispose();
          k.byMaterial.delete(mat);
        }
      }
      k.tinted?.set.commit();
      k.shadow?.commit();
    }
  }

  private visit = (o: Object3D) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || (mesh as unknown as InstancedMesh).isInstancedMesh) return;
    const k = this.kinds.get(mesh.geometry);
    if (!k) return;
    if (mesh.layers.mask !== 1 << PROXY_LAYER) mesh.layers.set(PROXY_LAYER);
    const mat = mesh.material as MeshBasicMaterial;
    if (k.tint) {
      if (mat.opacity <= 0.002) return;
      if (!k.tinted) {
        k.tinted = {
          set: new GrowingInstances(this.group, mesh.geometry, k.tint, { alpha: true, color: true, renderOrder: mesh.renderOrder }),
          idle: 0,
        };
      }
      const s = k.tinted.set;
      const i = s.next();
      s.mesh.setMatrixAt(i, mesh.matrixWorld);
      s.mesh.setColorAt(i, this.scratch.copy(mat.color));
      s.alpha!.setX(i, mat.opacity);
      return;
    }
    if (k.shadowGeo && mesh.castShadow) {
      k.shadow ??= new GrowingInstances(this.group, k.shadowGeo, this.shadowMat, { shadowOnly: true });
      const si = k.shadow.next(); // before reading .mesh: next() can replace it
      k.shadow.mesh.setMatrixAt(si, mesh.matrixWorld);
    }
    let b = k.byMaterial.get(mat);
    if (!b) {
      b = {
        set: new GrowingInstances(this.group, mesh.geometry, mat, {
          castShadow: mesh.castShadow && !k.shadowGeo,
          receiveShadow: mesh.receiveShadow,
          renderOrder: mesh.renderOrder,
        }),
        idle: 0,
      };
      k.byMaterial.set(mat, b);
    }
    const i = b.set.next();
    b.set.mesh.setMatrixAt(i, mesh.matrixWorld);
  };

  dispose() {
    for (const g of [...this.kinds.keys()]) this.forget(g);
    this.shadowMat.dispose();
    this.group.removeFromParent();
  }
}
