"""Makes a .glb smaller by storing the surface directions (normals) in 1 byte per axis instead of 4. Nothing visible changes.
Usage: python shrink_glb.py file.glb   (needs numpy; make_shoreline.py runs it by itself)"""
import json, struct, sys
import numpy as np


def shrink(path, keep_uv=None):
    """keep_uv: the materials that have a picture on them. The others lose their picture positions, and ice its fine color steps"""
    raw = open(path, 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]; j = json.loads(raw[20:20 + n]); start = 20 + n + 8; data = raw[start:]
    if 'KHR_mesh_quantization' in j.get('extensionsUsed', []): return
    normal = {p['attributes']['NORMAL'] for m in j['meshes'] for p in m['primitives'] if 'NORMAL' in p['attributes']}; new = {}
    for a in normal:
        A = j['accessors'][a]; assert A['componentType'] == 5126 and 'byteStride' not in j['bufferViews'][A['bufferView']]
        V = j['bufferViews'][A['bufferView']]; v = np.frombuffer(data, '<f4', A['count'] * 3, V.get('byteOffset', 0) + A.get('byteOffset', 0)).reshape(-1, 3)
        q = np.zeros((A['count'], 4), 'i1'); q[:, :3] = np.clip(np.round(v * 127), -127, 127); new[A['bufferView']] = q.tobytes()
        A.update(componentType=5120, normalized=True); A.pop('byteOffset', None); A.pop('min', None); A.pop('max', None); V['byteStride'] = 4
    if keep_uv:
        ps = [(p, j['materials'][p['material']]['name'].split('.')[0]) for m in j['meshes'] for p in m['primitives']]
        for p, n in ps:
            if n not in keep_uv: p['attributes'].pop('TEXCOORD_0', None)
            c = p['attributes'].get('COLOR_0'); A = j['accessors'][c] if c is not None else None
            if n == 'Ice' and A and A['componentType'] == 5123:
                V = j['bufferViews'][A['bufferView']]; v = np.frombuffer(data, '<u2', A['count'] * 4, V.get('byteOffset', 0) + A.get('byteOffset', 0)); new[A['bufferView']] = np.round(v / 257).astype('u1').tobytes(); A.update(componentType=5121); A.pop('byteOffset', None); V.pop('byteStride', None)
        used = {a for p, _ in ps for a in p['attributes'].values()} | {p['indices'] for p, _ in ps}; views = {j['accessors'][a]['bufferView'] for a in used}; assert not j.get('images') and not j.get('animations')
        ai = {a: i for i, a in enumerate(sorted(used))}; vi = {v: i for i, v in enumerate(sorted(views))}
        for p, _ in ps: p['attributes'] = {k: ai[a] for k, a in p['attributes'].items()}; p['indices'] = ai[p['indices']]
        j['accessors'] = [j['accessors'][a] for a in sorted(used)]; j['bufferViews'] = [j['bufferViews'][v] for v in sorted(views)]; new = {vi[v]: b for v, b in new.items() if v in vi}
        for a in j['accessors']: a['bufferView'] = vi[a['bufferView']]
    out = bytearray()
    for i, V in enumerate(j['bufferViews']):
        o = V.get('byteOffset', 0); b = new.get(i) or data[o:o + V['byteLength']]; out += bytes(-len(out) % 4); V['byteOffset'] = len(out); V['byteLength'] = len(b); out += b
    out += bytes(-len(out) % 4); j['buffers'][0]['byteLength'] = len(out)
    for k in ('extensionsUsed', 'extensionsRequired'): j.setdefault(k, []).append('KHR_mesh_quantization')
    t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4)
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(t) + len(out)) + struct.pack('<I4s', len(t), b'JSON') + t + struct.pack('<I4s', len(out), b'BIN\0') + out)


if __name__ == '__main__': shrink(sys.argv[1])
