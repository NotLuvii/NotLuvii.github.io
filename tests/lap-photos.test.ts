import { existsSync, readFileSync, statSync } from "node:fs";
import { DataTexture, type MeshStandardMaterial, type Texture, Vector3, type WebGLRenderer } from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { buildWorld } from "../src/lap/world";
import { loadPhotos, type PhotoEntry } from "../src/lap/world/photos";
import { loadProps } from "../src/lap/world/props";
import { fromFiles } from "./support/props";

/* His own car photos, from his photo site, on the lap's hoardings and the paddock's walls:
   public/photos/photos.json and its KTX2 files, built by `npm run photos`. */

const MANIFEST = "public/photos/photos.json";
const manifest = (): PhotoEntry[] => JSON.parse(readFileSync(MANIFEST, "utf8"));
const KTX2_ID = Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]);

/** A world with its props loaded, as the lap has it once they arrive. */
async function loadedWorld() {
  const world = buildWorld("low");
  await loadProps(world.group, "./models/", fromFiles());
  world.group.updateMatrixWorld(true);
  return world;
}
const slotsOf = (w: ReturnType<typeof buildWorld>) => [...w.slots.hoardings, ...w.slots.walls];
const renderer = {} as WebGLRenderer;
/** Stands in for the KTX2 loader: a texture that remembers its URL. */
/** A loader that gives each URL a 1-pixel texture (or a 404 for the missing ones), and counts how
    often it was freed. */
const fake = (missing: string[] = []) => {
  const loader = {
    disposed: 0,
    load(url: string): Promise<Texture> {
      if (missing.some((m) => url.endsWith(m))) return Promise.reject(new Error(`404: ${url}`));
      const t = new DataTexture(new Uint8Array(4), 1, 1);
      t.name = url;
      return Promise.resolve(t);
    },
    dispose() {
      loader.disposed++;
    },
  };
  return loader;
};

describe("the photo manifest", () => {
  const HOARDINGS = buildWorld("low").slots.hoardings.length;
  const WALLS = 3;

  it("has every photo on a slot of its own, hoardings first, then the paddock's walls", () => {
    const m = manifest();
    expect(m.length).toBeGreaterThan(0);
    expect(m.length).toBeLessThanOrEqual(HOARDINGS + WALLS);
    expect(new Set(m.map((p) => p.slot)).size).toBe(m.length);
    expect(new Set(m.map((p) => p.id)).size).toBe(m.length);
    for (const p of m) {
      expect(Number.isInteger(p.slot) && p.slot >= 0 && p.slot < HOARDINGS + WALLS, `${p.id} slot ${p.slot}`).toBe(true);
      expect(p.project.length, p.id).toBeGreaterThan(0);
    }
  });

  it("every photo in the manifest exists, is under its size cap, and has the slot's aspect", () => {
    for (const p of manifest()) {
      const f = `public/photos/${p.file}`;
      expect(existsSync(f), f).toBe(true);
      expect(statSync(f).size, f).toBeLessThanOrEqual(220 * 1024);
      const b = readFileSync(f);
      expect(b.subarray(0, 12).equals(KTX2_ID), `${f} is KTX2`).toBe(true);
      // The KTX2 header: identifier, vkFormat, typeSize, then the pixel width and height.
      expect([b.readUInt32LE(20), b.readUInt32LE(24)], f).toEqual([p.width, p.height]);
      expect(p.width / p.height, f).toBeCloseTo(p.slot < HOARDINGS ? 2 : 1.5, 6);
      // Block compression works in 4×4 blocks.
      expect([p.width % 4, p.height % 4], f).toEqual([0, 0]);
    }
  });

  it("the manifest only names images from the photo site's asset map", () => {
    const ids = readFileSync("art/ln-photos-ids.txt", "utf8").split(/\r?\n/).filter(Boolean);
    expect(ids.length).toBeGreaterThan(50);
    for (const p of manifest()) expect(ids, p.id).toContain(p.id);
  });
});

describe("the photos on the lap", () => {
  let world: Awaited<ReturnType<typeof loadedWorld>>;
  beforeAll(async () => {
    world = await loadedWorld();
  });

  it("lists the paddock's three walls as slots, left to right, once the paddock has loaded", () => {
    expect(buildWorld("low").slots.walls).toEqual([]);
    expect(world.slots.walls.map((m) => m.name)).toEqual(["paddock-wall-0", "paddock-wall-1", "paddock-wall-2"]);
  });

  it("shows every slot's picture upright and unmirrored to its reader", () => {
    for (const slot of slotsOf(world)) {
      const g = slot.geometry;
      const uv = g.getAttribute("uv");
      const at = (u: number, v: number) => {
        for (let i = 0; i < uv.count; i++)
          if (Math.abs(uv.getX(i) - u) < 1e-4 && Math.abs(uv.getY(i) - v) < 1e-4)
            return new Vector3().fromBufferAttribute(g.getAttribute("position"), i).applyMatrix4(slot.matrixWorld);
        throw new Error(`${slot.name} has no corner at (${u}, ${v})`);
      };
      const n = new Vector3().fromBufferAttribute(g.getAttribute("normal"), 0).transformDirection(slot.matrixWorld);
      // The reader looks against the face's normal; their right is that view direction crossed with up.
      const right = n.clone().negate().cross(new Vector3(0, 1, 0));
      const topLeft = at(0, 0);
      expect(at(1, 0).sub(topLeft).dot(right), `${slot.name}: left to right`).toBeGreaterThan(0);
      expect(topLeft.y - at(0, 1).y, `${slot.name}: top above bottom`).toBeGreaterThan(0);
    }
  });

  it("puts each photo on its slot with a material of its own, and leaves the other slots as they were", async () => {
    const w = await loadedWorld();
    const slots = slotsOf(w);
    const before = slots.map((s) => s.material);
    const m = manifest();
    expect(await loadPhotos(renderer, slots, "./", fake(), m)).toBe(m.length);
    const taken = new Set(m.map((p) => p.slot));
    slots.forEach((s, i) => {
      if (!taken.has(i)) return expect(s.material, s.name).toBe(before[i]);
      const mat = s.material as MeshStandardMaterial;
      expect(mat, s.name).not.toBe(before[i]);
      expect(mat.map?.name, s.name).toBe(`./photos/${m.find((p) => p.slot === i)!.file}`);
      expect(mat.emissiveMap, s.name).toBe(mat.map);
    });
    const walls = w.slots.walls.map((s) => s.material);
    expect(new Set(walls).size).toBe(walls.length);
  });

  it("leaves a board as it was when its photo fails, with a warning, and skips a slot that isn't there", async () => {
    const w = await loadedWorld();
    const m = manifest();
    const failing = m[0];
    const board = slotsOf(w)[failing.slot];
    const material = board.material;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await loadPhotos(renderer, slotsOf(w), "./", fake([failing.file]), m)).toBe(m.length - 1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(board.material).toBe(material);
    // Without the paddock, its walls aren't there to take a photo.
    const bare = buildWorld("low");
    const onWalls = m.filter((p) => p.slot >= bare.slots.hoardings.length).length;
    expect(await loadPhotos(renderer, slotsOf(bare), "./", fake(), m)).toBe(m.length - onWalls);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("frees the decoder once the photos are in, a failed one included, and when the list can't be read", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const m = manifest();
    const loaded = fake([m[0].file]);
    await loadPhotos(renderer, slotsOf(await loadedWorld()), "./", loaded, m);
    expect(loaded.disposed).toBe(1);
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    const unread = fake();
    await loadPhotos(renderer, slotsOf(buildWorld("low")), "./", unread);
    expect(unread.disposed).toBe(1);
    fetchSpy.mockRestore();
    warn.mockRestore();
  });

  it("draws every hoarding photo in front of its board at any distance, before and after its picture", async () => {
    const w = await loadedWorld();
    const inFront = () =>
      w.slots.hoardings.forEach((b) => {
        const mat = b.material as MeshStandardMaterial;
        expect(mat.polygonOffset, b.name).toBe(true);
        expect(mat.polygonOffsetFactor, b.name).toBeLessThan(0);
        expect(mat.polygonOffsetUnits, b.name).toBeLessThan(0);
      });
    inFront();
    await loadPhotos(renderer, slotsOf(w), "./", fake(), manifest());
    inFront();
  });

  it("never throws, even when the manifest can't be read", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    expect(await loadPhotos(renderer, slotsOf(buildWorld("low")), "./", fake())).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
    fetchSpy.mockRestore();
    warn.mockRestore();
  });
});
