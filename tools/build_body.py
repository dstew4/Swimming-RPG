"""Bakes body.js (one swimmer's body, rigged) from the MakeHuman assets, which are CC0.

    git clone --depth 1 https://github.com/makehumancommunity/makehuman
    pip install numpy fast-simplification
    python3 tools/build_body.py makehuman/makehuman/data body.js

Only needed to change the body shape. The game ships the result.
Space in the output: x toward the head, y toward the back, z toward the swimmer's right, in pool yards. Origin at the pelvis.
"""
import sys, json, base64
import numpy as np
import fast_simplification

DATA, OUT = sys.argv[1], sys.argv[2]
HEIGHT = 2.09                      # 1.91 m in yards

verts, faces, group = [], [], ''
for line in open(f'{DATA}/3dobjs/base.obj'):
    p = line.split()
    if not p: continue
    if p[0] == 'v': verts.append([float(x) for x in p[1:4]])
    elif p[0] == 'g': group = p[1]
    elif p[0] == 'f' and group == 'body': faces.append([int(x.split('/')[0]) - 1 for x in p[1:]])
V = np.array(verts)

def target(name, w):
    for line in open(f'{DATA}/targets/{name}.target'):
        if line[0] == '#' or not line.strip(): continue
        i, x, y, z = line.split(); V[int(i)] += w * np.array([float(x), float(y), float(z)])
for race in ('caucasian', 'african', 'asian'): target(f'macrodetails/{race}-male-young', 1 / 3)
target('macrodetails/universal-male-young-maxmuscle-averageweight', .62)
target('macrodetails/universal-male-young-averagemuscle-averageweight', .38)
target('torso/torso-vshape-incr', .55)

rig = json.load(open(f'{DATA}/rigs/default.mhskel'))
weights = json.load(open(f'{DATA}/rigs/default_weights.mhw'))['weights']
head = {b: V[rig['joints'][d['head']]].mean(0) for b, d in rig['bones'].items()}
tail = {b: V[rig['joints'][d['tail']]].mean(0) for b, d in rig['bones'].items()}

# The game's skeleton: name, parent, and the MakeHuman bone whose head is the joint.
BONES = [('hips', None, 'spine05'), ('spine1', 'hips', 'spine04'), ('spine2', 'spine1', 'spine03'), ('chest', 'spine2', 'spine02'), ('neck', 'chest', 'neck01'), ('head', 'neck', 'head')]
for s in 'LR':
    BONES += [('clav' + s, 'chest', 'clavicle.' + s), ('delt' + s, 'clav' + s, 'upperarm01.' + s), ('arm' + s, 'delt' + s, 'upperarm01.' + s), ('fore' + s, 'arm' + s, 'lowerarm01.' + s), ('twist' + s, 'fore' + s, 'lowerarm02.' + s), ('hand' + s, 'twist' + s, 'wrist.' + s), ('fing' + s, 'hand' + s, 'finger3-1.' + s),
              ('thigh' + s, 'hips', 'upperleg01.' + s), ('shin' + s, 'thigh' + s, 'lowerleg01.' + s), ('foot' + s, 'shin' + s, 'foot.' + s), ('toes' + s, 'foot' + s, 'toe2-1.' + s)]
index = {b[0]: i for i, b in enumerate(BONES)}
def owner(b):
    """Which game bone each MakeHuman bone's weights go to."""
    s = b[-1] if b[-2:-1] == '.' else ''; n = b[:-2] if s else b
    for key, to in [('upperarm01', 'delt'), ('upperarm02', 'arm'), ('shoulder01', 'clav'), ('clavicle', 'clav'), ('lowerarm01', 'fore'), ('lowerarm02', 'twist'), ('wrist', 'hand'), ('metacarpal', 'hand'), ('finger1', 'hand'), ('finger', 'fing'),
                    ('upperleg', 'thigh'), ('lowerleg', 'shin'), ('foot', 'foot'), ('toe', 'toes')]:
        if s and n.startswith(key): return index[to + s]
    for key, to in [('root', 'hips'), ('pelvis', 'hips'), ('spine05', 'hips'), ('spine04', 'spine1'), ('spine03', 'spine2'), ('spine02', 'chest'), ('spine01', 'chest'), ('breast', 'chest'), ('neck', 'neck')]:
        if n.startswith(key): return index[to]
    return index['head']
W = np.zeros((len(V), len(BONES)))
for b, list_ in weights.items():
    for i, w in list_: W[int(i), owner(b)] += w

used = np.unique(np.concatenate([np.array(f) for f in faces])); remap = -np.ones(len(V), int); remap[used] = np.arange(len(used))
tris = np.array([t for f in faces for t in ([f[0], f[1], f[2]], [f[0], f[2], f[3]]) if len(f) == 4]); tris = remap[tris]
# Swimmers hold their fingers together: swing each finger in line with the middle one.
def rot(axis, a):
    x, y, z = axis; K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
unit = lambda v: v / np.linalg.norm(v)
for s in 'LR':
    along = unit(tail[f'finger3-3.{s}'] - head[f'finger3-1.{s}'])
    for f, keep in ((1, .45), (2, .12), (4, .12), (5, .12)):
        base = head[f'finger{f}-1.{s}']; d = unit(tail[f'finger{f}-3.{s}'] - base); axis = np.cross(d, along); n = np.linalg.norm(axis); angle = np.arcsin(min(1, n)) * (1 - keep); R = rot(axis / n, angle); share = np.zeros(len(V))
        for b, list_ in weights.items():
            if b.startswith(f'finger{f}-') and b.endswith(s):
                for i, w in list_: share[int(i)] += w
        share = np.minimum(share, 1)[:, None]; V[:] = V + share * ((V - base) @ R.T + base - V)
lo, hi = V[used, 1].min(), V[used, 1].max(); scale = HEIGHT / (hi - lo); origin = head['spine05']
conv = lambda p: np.stack([(p[..., 1] - origin[1]), -(p[..., 2] - origin[2]), -(p[..., 0] - origin[0])], -1) * scale
P, W = conv(V[used]), W[used]
W[W.sum(1) == 0, 0] = 1; W /= W.sum(1, keepdims=True)
joints = [conv(head[b[2]]) for b in BONES]
extra = {'eyeL': conv(head['eye.L']), 'eyeR': conv(head['eye.R']), 'tipL': conv(tail['finger3-3.L']), 'tipR': conv(tail['finger3-3.R']), 'ballL': conv(tail['toe2-1.L']), 'heelL': conv(head['foot.L']),
         'indexL': conv(head['finger2-1.L']), 'pinkyL': conv(head['finger5-1.L'])}

def normals(p, t):
    n = np.zeros_like(p); f = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    for k in range(3): np.add.at(n, t[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
def neighbours(p, t, x):
    s, c = np.zeros((len(p),) + x.shape[1:]), np.zeros(len(p))
    for a, b in ((0, 1), (1, 2), (2, 0), (1, 0), (2, 1), (0, 2)): np.add.at(s, t[:, a], x[t[:, b]]); np.add.at(c, t[:, a], 1)
    return s / np.maximum(c, 1).reshape((-1,) + (1,) * (x.ndim - 1))
# Racing suits are stiff and bridge the gaps: smooth the body under the jammer, then stand it off the skin a little.
suit = np.clip((.10 - P[:, 0]) / .05, 0, 1) * np.clip((P[:, 0] + .42) / .05, 0, 1) * (np.abs(P[:, 2]) < .33); cloth = P.copy()
for _ in range(50):
    for k in (.6, -.61): cloth += (suit * k)[:, None] * (neighbours(P, tris, cloth) - cloth)     # there and back, so it keeps its volume
P = cloth + normals(cloth, tris) * (suit * .012)[:, None]
# Creases between muscles, baked as shade: how far each point sits below the average of its surroundings.
N = normals(P, tris); smooth = P.copy()
for _ in range(14): smooth = neighbours(P, tris, smooth)
hollow = ((smooth - P) * N).sum(1)
for _ in range(2): hollow = .5 * hollow + .5 * neighbours(P, tris, hollow)
shade = np.clip(1 - np.clip(hollow, 0, None) * 38, .45, 1) + np.clip(-hollow, 0, .006) * 10
shade = np.clip(shade, 0, 1.06) / 1.06

def pack(p, w, sh, t):
    top = np.argsort(-w, 1)[:, :4]; tw = np.take_along_axis(w, top, 1); tw /= tw.sum(1, keepdims=True)
    q = np.round(tw * 255).astype(int); q[:, 0] += 255 - q.sum(1)
    b64 = lambda a: base64.b64encode(a.tobytes()).decode()
    return {'n': len(p), 'pos': b64(np.round(p / 1.6 * 32767).astype('<i2')), 'bone': b64(top.astype('u1')), 'wt': b64(q.astype('u1')), 'shade': b64(np.round(sh * 255).astype('u1')), 'tri': b64(t.astype('<u2'))}
def simpler(count):
    p, t = fast_simplification.simplify(P.astype('f4'), tris.astype('i4'), target_count=count, agg=4)
    near = np.array([np.argmin(((P - a) ** 2).sum(1)) for a in p]); return pack(p, W[near], shade[near], t)
# Merge nothing in the full mesh; the lighter ones are for far lanes, officials and the crowd.
out = {'bones': [[b[0], index[b[1]] if b[1] else -1] + [round(float(x), 4) for x in joints[i]] for i, b in enumerate(BONES)], 'marks': {k: [round(float(x), 4) for x in v] for k, v in extra.items()},
       'full': pack(P, W, shade, tris), 'mid': simpler(5200), 'low': simpler(250)}
open(OUT, 'w').write('/* A rigged human body, baked by tools/build_body.py from MakeHuman assets (CC0). */\n(function (r) { r.BODY = ' + json.dumps(out, separators=(',', ':')) + '; })(typeof self !== "undefined" ? self : globalThis);\n')
print('verts', len(P), 'tris', len(tris), 'x', P[:, 0].min(), P[:, 0].max(), 'y', P[:, 1].min(), P[:, 1].max(), 'z', P[:, 2].min(), P[:, 2].max())
for b in out['bones']: print(b)
print(out['marks'], {k: (out[k]['n'], len(out[k]['tri']) // 8) for k in ('full', 'mid', 'low')})
