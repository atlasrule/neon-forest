# Bakes the forest's light with Cycles.   Blender --background --factory-startup --python bake.py -- world.json outdir layer [samples] [size]
# layers: sky (three heights), sky10, direct (moonlight on four sheets), moon (what it does afterwards, in colour), neonA, neonB (three groups of lights each)
import bpy, sys, json, base64, math, time
import numpy as np
world, out, layer = sys.argv[sys.argv.index('--') + 1:][:3]; rest = sys.argv[sys.argv.index('--') + 4:]
SPP = int(rest[0]) if rest else 256; SIZE = int(rest[1]) if len(rest) > 1 else 2048
W = json.load(open(world)); MAP = 480.0; t0 = time.time()
arr = lambda s, t=np.float32: np.frombuffer(base64.b64decode(s), dtype=t)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; cy = sc.cycles
pr = bpy.context.preferences.addons['cycles'].preferences
try:
    pr.compute_device_type = 'METAL'; pr.get_devices()
    for d in pr.devices: d.use = d.type == 'METAL'
    cy.device = 'GPU'
except Exception as e: print('CPU:', e)
cy.samples = SPP; cy.use_denoising = False; cy.use_light_tree = True; cy.max_bounces = 6; cy.diffuse_bounces = 4; cy.transmission_bounces = 4; cy.transparent_max_bounces = 32
cy.sample_clamp_indirect = 4; cy.caustics_reflective = cy.caustics_refractive = False; sc.view_settings.view_transform = 'Raw'
NEON = layer.startswith('neon'); lo = 0 if layer == 'neonA' else 3

def material(name, build):
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree; n.nodes.clear(); o = n.nodes.new('ShaderNodeOutputMaterial'); n.links.new(build(n), o.inputs['Surface']); return m
def diff(n, a): d = n.nodes.new('ShaderNodeBsdfDiffuse'); d.inputs['Color'].default_value = (a, a, a, 1); return d.outputs[0]
def solid(*a): return lambda n: diff3(n, a * 3 if len(a) == 1 else a)
def diff3(n, a): d = n.nodes.new('ShaderNodeBsdfDiffuse'); d.inputs['Color'].default_value = (*a, 1); return d.outputs[0]
ATL = bpy.data.images.new('leaf', W['leafW'], W['leafH'], alpha=False); ATL.colorspace_settings.name = 'Non-Color'
_a = np.frombuffer(base64.b64decode(W['leaf']), np.uint8).astype(np.float32) / 255; ATL.pixels.foreach_set(np.stack([_a, _a, _a, np.ones_like(_a)], 1).ravel()); ATL.update()
def leaf(cut, refl, thru):   # light passes between the leaves of a spray in their true shape, through the blades, and off them
    def f(n):
        t = n.nodes.new('ShaderNodeBsdfTranslucent'); t.inputs['Color'].default_value = (*thru, 1); a = n.nodes.new('ShaderNodeMixShader'); a.inputs[0].default_value = .45; n.links.new(diff3(n, refl), a.inputs[1]); n.links.new(t.outputs[0], a.inputs[2])
        if not cut: return a.outputs[0]
        g = n.nodes.new('ShaderNodeBsdfTransparent'); b = n.nodes.new('ShaderNodeMixShader'); i = n.nodes.new('ShaderNodeTexImage'); i.image = ATL; m = n.nodes.new('ShaderNodeMath'); m.operation = 'GREATER_THAN'; m.inputs[1].default_value = .45; n.links.new(i.outputs['Color'], m.inputs[0]); n.links.new(m.outputs[0], b.inputs[0]); n.links.new(g.outputs[0], b.inputs[1]); n.links.new(a.outputs[0], b.inputs[2]); return b.outputs[0]
    return f
def glow(ch, k):
    def f(n): e = n.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = tuple(1. if i == ch - lo else 0. for i in range(3)) + (1,); e.inputs['Strength'].default_value = k; return e.outputs[0]
    return f
BARK, LEAF, FLESH, ROCK, EARTH = material('bark', solid(.21, .165, .13)), material('leaf', leaf(True, (.13, .27, .19), (.17, .40, .15))), material('flesh', solid(.42, .35, .30)), material('rock', solid(.21, .22, .24)), None
BLADE = material('blade', leaf(False, (.12, .25, .10), (.15, .34, .09)))
def soil(n): v = n.nodes.new('ShaderNodeVertexColor'); v.layer_name = 'c'; d = n.nodes.new('ShaderNodeBsdfDiffuse'); n.links.new(v.outputs['Color'], d.inputs['Color']); return d.outputs[0]
EARTH = material('earth', soil)
lit = {}
def lamp(ch, k): return lit.setdefault((ch, k), material(f'lamp{ch}{k}', glow(ch, k))) if NEON and lo <= ch < lo + 3 else FLESH

# y up in the page, z up here
def mesh(name, p, idx, mats, mi=None):
    v = np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1).astype(np.float32); f = idx.reshape(-1, 3).astype(np.int32); m = bpy.data.meshes.new(name); m.vertices.add(len(v)); m.vertices.foreach_set('co', v.ravel()); m.loops.add(f.size); m.loops.foreach_set('vertex_index', f.ravel()); m.polygons.add(len(f)); m.polygons.foreach_set('loop_start', np.arange(0, f.size, 3, dtype=np.int32))
    for a in mats: m.materials.append(a)
    if mi is not None: m.polygons.foreach_set('material_index', mi.astype(np.int32))
    m.update(); m.validate(); return m
from mathutils import Matrix
Y = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))); YI = Y.inverted()
def put(m, e): o = bpy.data.objects.new(m.name, m); sc.collection.objects.link(o); o.matrix_world = Y @ Matrix([[float(e[c * 4 + r]) for c in range(4)] for r in range(4)]) @ YI; return o
count = 0; STONE = []
for q in W['obj']:
    p = arr(q['pos']).reshape(-1, 3); idx = arr(q['idx'], np.uint32); part = arr(q['part']); tri = part[idx.reshape(-1, 3)].mean(1); M = arr(q['mat']).reshape(-1, 16); ch = arr(q['ch']).astype(int); k = q['kind']
    if layer == 'direct' and k == 'mush': M = M[np.linalg.norm(M[:, 4:7], axis=1) > .45]; ch = np.full(len(M), -1)   # what stands lower than a hand would only blot itself out
    if k in ('tree', 'far', 'log'):
        me = mesh(k, p, idx, [BARK, LEAF], (tri > .5).astype(int))
        if q['uv']: a = arr(q['uv']).reshape(-1, 2); t = int(q['tile']); u = np.stack([(t % 2 + np.clip(a[:, 0], .004, .996)) * .5, (t // 2 + np.clip(a[:, 1] - 1, .004, .996)) / 3], 1).astype(np.float32); l = me.uv_layers.new(name='uv'); vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi); l.data.foreach_set('uv', u[vi].ravel())
        [put(me, e) for e in M]
    elif k == 'rock':
        me = mesh(k, p, idx, [ROCK]); [put(me, e) for e in M]
        for e in M: E4 = e.reshape(4, 4); w = p @ E4[:3, :3] + E4[3, :3]; STONE.append((np.stack([w[:, 0], -w[:, 2], w[:, 1]], 1), idx.reshape(-1, 3)))
    elif k == 'mush':   # the gills shine most, the cap a little, the stem not at all
        by = {}
        for e, c in zip(M, ch):
            if c not in by: by[c] = mesh(f'mush{c}', p, idx, [FLESH, lamp(c, 1.0), lamp(c, .30)], np.where((tri > 1.5) & (tri < 2.5), 1, np.where((tri > .5) & (tri < 1.5) | (tri > 2.5) & (tri < 3.5), 2, 0)))
            put(by[c], e)
    count += len(M)
if NEON:
    for (x, y, z, c), r, k in [(a, .24, 1.6) for a in W['pods']] + [(a, .055, 2.5) for a in W['magic']]:
        if lo <= int(c) < lo + 3: bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=r, location=(x, -z, y)); bpy.context.object.data.materials.append(lamp(int(c), k))
# the ground, and invisible copies of it that only catch light
n = W['hn']; h = arr(W['h']).reshape(n, n); st = 3; H = h[st // 2::st, st // 2::st]; k = k_ = H.shape[0]; g = ((np.arange(k) * st + st // 2 + .5) / n - .5) * MAP; X, Z = np.meshgrid(g, g)
a = (np.arange(k - 1)[:, None] * k + np.arange(k - 1)[None, :]).ravel(); quads = np.stack([a, a + k, a + 1, a + 1, a + k, a + k + 1], 1)
G = arr(W['grass']).reshape(n, n); GS = np.maximum(G[st // 2::st, st // 2::st], 0);   # below 0 it means stones, and there is no grass
WS = arr(W['wet']).reshape(n, n)[st // 2::st, st // 2::st]
def land(name, up, mat): return mesh(name, np.stack([X.ravel(), np.maximum(H, -3).ravel() + (up if np.isscalar(up) else up.ravel()), Z.ravel()], 1), quads, [mat])
def link(m): o = bpy.data.objects.new(m.name, m); sc.collection.objects.link(o); return o
def colours(m, c): a = m.color_attributes.new(name='c', type='FLOAT_COLOR', domain='POINT'); a.data.foreach_set('color', np.concatenate([c, np.ones((len(c), 1))], 1).astype(np.float32).ravel())
earth = land('earth', 0, EARTH); g_, w_ = GS.ravel()[:, None], np.clip(WS.ravel()[:, None], 0, 1); inl = np.clip((H.ravel()[:, None] - .45) / .4, 0, 1)
colours(earth, np.array([[.30, .27, .26]]) * (1 - inl) + inl * ((np.array([[.21, .145, .10]]) * (1 - w_ * .6) + np.array([[.10, .16, .07]]) * w_ * .6) * (1 - g_ * .8) + np.array([[.05, .075, .035]]) * g_ * .8)); link(earth)
# the meadows, blade by blade: four square metres of grass, from thin to thick, laid over the land wherever any grows
rnd = np.random.default_rng(9); cells = int(MAP); tiles = {}
for lv in range(1, 5):
    d = lv / 4; k = int(420 * .62 * d); tf = rnd.random((44, 2)); P = tf[np.arange(k) % 44] + rnd.normal(0, .045, (k, 2)); lone = rnd.random(k) < .22; P[lone] = rnd.random((lone.sum(), 2)); a = rnd.random(k) * 6.283; hh = (.55 + .55 * rnd.random(k)) * (.15 + .25 * rnd.random(k) ** 2) * 1.12 * (.45 + .55 * d); wd = .0068; sx, sz = np.cos(a), np.sin(a); lean = .25 + .45 * rnd.random(k)
    v = np.zeros((k, 5, 3)); f = lambda t, s: np.stack([P[:, 0] - .5 + sx * s * wd * (1 - .6 * t) - sz * hh * lean * t * t, hh * t * (1 - .1 * t) - .02, P[:, 1] - .5 + sz * s * wd * (1 - .6 * t) + sx * hh * lean * t * t], 1)
    v[:, 0], v[:, 1], v[:, 2], v[:, 3], v[:, 4] = f(0, -1), f(0, 1), f(.55, -1), f(.55, 1), f(1, 0); b = np.arange(k)[:, None] * 5; ix = (b + np.array([0, 1, 2, 2, 1, 3, 2, 3, 4])).ravel(); tiles[lv] = mesh(f'grass{lv}', v.reshape(-1, 3).astype(np.float32), ix, [BLADE])
gi = lambda x, z, A: A[min(n - 1, max(0, int((z / MAP + .5) * n))), min(n - 1, max(0, int((x / MAP + .5) * n)))]; laid = 0
for j in range(cells):
    for i in range(cells):
        x, z = i + .5 - MAP / 2, j + .5 - MAP / 2; a, b = int(i * n / MAP), int(j * n / MAP); m = float(G[b:b + 4, a:a + 4].mean())
        if m < .08: continue
        dx, dz = float(gi(x + .5, z, h) - gi(x - .5, z, h)), float(gi(x, z + .5, h) - gi(x, z - .5, h)); t = (i * 7 + j * 13) % 4; c, s_ = [(1, 0), (0, 1), (-1, 0), (0, -1)][t]
        o = bpy.data.objects.new('g', tiles[min(4, max(1, round(m * 4)))]); sc.collection.objects.link(o); R = Matrix(((c, 0, -s_, x), (dx * c + dz * s_, 1, -dx * s_ + dz * c, float(gi(x, z, h))), (s_, 0, c, z), (0, 0, 0, 1))); o.matrix_world = Y @ R @ YI; laid += 1
print(laid, 'square metres of grass', flush=True)
img = bpy.data.images.new('bake', SIZE, SIZE, float_buffer=True, alpha=False); img.colorspace_settings.name = 'Non-Color'
RM = material('catch', solid(.8)); t = RM.node_tree.nodes.new('ShaderNodeTexImage'); t.image = img; RM.node_tree.nodes.active = t
# Where a rock lies on the land, the light has to be caught on top of it: inside the stone it is black. A ray sent up from within leaves through a face that
# looks up; under the roof of a cave it meets one that looks down, and there it stays as dark as it is
from mathutils.bvhtree import BVHTree
from mathutils import Vector as V3
_o = np.cumsum([0] + [len(v) for v, _ in STONE]); TREE = BVHTree.FromPolygons(np.concatenate([v for v, _ in STONE]).tolist(), np.concatenate([f + o for (_, f), o in zip(STONE, _o)]).tolist())
UP = V3((0, 0, 1))
def out_of(x, z, y):   # the height at which the point is out in the open
    y0 = y
    for _ in range(8):
        q, nn, _i, _d = TREE.ray_cast(V3((x, -z, y)), UP)
        if q is None or nn.z <= 0: break
        y = q.z + .004
    return y + .07 if y > y0 else y
def catcher(up):
    global CATCH
    base = np.maximum(H, -3) + up; CATCH = np.array([out_of(x, z, y) for x, z, y in zip(X.ravel().tolist(), Z.ravel().tolist(), base.ravel().tolist())], np.float32).reshape(base.shape); up = CATCH - np.maximum(H, -3); LIFT[:] = CATCH - base > .001
    m = land('catch', up, RM); uv = m.uv_layers.new(name='uv'); vi = np.empty(len(m.loops), np.int32); m.loops.foreach_get('vertex_index', vi); u = np.stack([X.ravel() / MAP + .5, Z.ravel() / MAP + .5], 1).astype(np.float32); uv.data.foreach_set('uv', u[vi].ravel())
    o = link(m); [setattr(o, 'visible_' + a, False) for a in ('diffuse', 'glossy', 'transmission', 'shadow', 'volume_scatter')]; m.polygons.foreach_set('use_smooth', np.ones(len(m.polygons), bool)); return o
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; bg = sc.world.node_tree.nodes.get('Background') or sc.world.node_tree.nodes.new('ShaderNodeBackground')
if not bg.outputs[0].links: o = sc.world.node_tree.nodes.new('ShaderNodeOutputWorld'); sc.world.node_tree.links.new(bg.outputs[0], o.inputs[0])
bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 1. if layer.startswith('sky') else 0.
if layer in ('moon', 'direct'):
    from mathutils import Vector
    d = W['moon']; L = bpy.data.lights.new('moon', 'SUN'); L.energy = math.pi; L.angle = .024; o = bpy.data.objects.new(L.name, L); sc.collection.objects.link(o); o.rotation_euler = Vector((d[0], -d[2], d[1])).to_track_quat('Z', 'Y').to_euler()
print(f'{layer}: {count} things, ready after {time.time() - t0:.1f} s', flush=True)
LIFT = np.zeros(H.shape, bool)
def heal(a):   # dots of the picture that still lie in the stone, where it is rougher than the net the light is caught with, take the light of those around them
    f = MAP / SIZE; near = LIFT.copy()
    for _ in range(2): near[1:] |= near[:-1]; near[:-1] |= near[1:]; near[:, 1:] |= near[:, :-1]; near[:, :-1] |= near[:, 1:]
    c = (np.arange(SIZE) + .5) * f - MAP / 2; u = np.clip((c - g[0]) / (g[1] - g[0]), 0, k_ - 1.001); i0 = u.astype(int); fr = u - i0; R, C = np.nonzero(near[np.ix_(i0, i0)])
    A = lambda dj, di: CATCH[i0[R] + dj, i0[C] + di]; fj, fi = fr[R], fr[C]; y = np.where(fi + fj < 1, A(0, 0) + (A(0, 1) - A(0, 0)) * fi + (A(1, 0) - A(0, 0)) * fj, A(1, 1) + (A(1, 0) - A(1, 1)) * (1 - fi) + (A(0, 1) - A(1, 1)) * (1 - fj))
    bad = np.zeros((SIZE, SIZE), bool); bad[R, C] = [out_of(x, z, q) > q for x, z, q in zip(c[C].tolist(), c[R].tolist(), y.tolist())]; full = ~bad; a = a.copy(); a[bad] = 0; total = bad.sum()
    for _ in range(24):
        if full.all(): break
        s_, w_ = np.zeros_like(a), np.zeros((SIZE, SIZE), np.float32)
        for dj in (-1, 0, 1):
            for di in (-1, 0, 1): r_ = np.roll(full, (dj, di), (0, 1)); s_ += np.roll(a, (dj, di), (0, 1)) * r_[:, :, None]; w_ += r_
        new = ~full & (w_ > 0); a[new] = s_[new] / w_[new][:, None]; full |= new
    print(f'  {LIFT.sum()} points lifted on to the rock, {total} dots healed', flush=True); return a
def bake(up, open_=False):
    o = catcher(up); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; t1 = time.time()
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'INDIRECT'} if layer == 'moon' else {'DIRECT'} if layer == 'direct' else {'DIRECT', 'INDIRECT'}, margin=2, use_clear=True); a = np.empty(SIZE * SIZE * 4, np.float32); img.pixels.foreach_get(a); bpy.data.objects.remove(o); a = a.reshape(SIZE, SIZE, 4)[:, :, :3].copy(); a = a if open_ else heal(a); print(f'  height {np.mean(up):.2f}: {time.time() - t1:.1f} s, mean {a.mean((0, 1))}, max {a.max((0, 1))}', flush=True); return a
if layer == 'sky': A = np.stack([bake(u).mean(2) for u in (.05, 2.2, 5.)], 2)
elif layer == 'sky10': A = np.repeat(bake(10.).mean(2)[:, :, None], 3, 2)
elif layer == 'direct':   # divided by the same light with nothing in its way, so that only the shadows remain
    A = np.stack([bake(u).mean(2) for u in (.05 + GS * .20, 1.5, 5., 8.5)], 2)
    for o in sc.objects: o.hide_render = o.type == 'MESH'
    A /= np.maximum(bake(.05, True).mean(2)[:, :, None], .05)
else: A = bake(.05 + GS * .24)      # in a meadow light lands on the blades, not on the earth under them
np.save(f'{out}/{layer}.npy', A); print(f'{layer} done in {time.time() - t0:.1f} s', flush=True)
