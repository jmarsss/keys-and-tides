"""Makes a .glb smaller by storing the surface directions (normals) in 1 byte per axis instead of 4. Nothing visible changes.
Usage: python shrink_glb.py file.glb   (needs numpy; make_shoreline.py runs it by itself)"""
import json, struct, sys
import numpy as np


def shrink(path):
    raw = open(path, 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]; j = json.loads(raw[20:20 + n]); start = 20 + n + 8; data = raw[start:]
    if 'KHR_mesh_quantization' in j.get('extensionsUsed', []): return
    normal = {p['attributes']['NORMAL'] for m in j['meshes'] for p in m['primitives'] if 'NORMAL' in p['attributes']}; new = {}
    for a in normal:
        A = j['accessors'][a]; assert A['componentType'] == 5126 and 'byteStride' not in j['bufferViews'][A['bufferView']]
        V = j['bufferViews'][A['bufferView']]; v = np.frombuffer(data, '<f4', A['count'] * 3, V.get('byteOffset', 0) + A.get('byteOffset', 0)).reshape(-1, 3)
        q = np.zeros((A['count'], 4), 'i1'); q[:, :3] = np.clip(np.round(v * 127), -127, 127); new[A['bufferView']] = q.tobytes()
        A.update(componentType=5120, normalized=True); A.pop('byteOffset', None); A.pop('min', None); A.pop('max', None); V['byteStride'] = 4
    out = bytearray()
    for i, V in enumerate(j['bufferViews']):
        o = V.get('byteOffset', 0); b = new.get(i) or data[o:o + V['byteLength']]; out += bytes(-len(out) % 4); V['byteOffset'] = len(out); V['byteLength'] = len(b); out += b
    out += bytes(-len(out) % 4); j['buffers'][0]['byteLength'] = len(out)
    for k in ('extensionsUsed', 'extensionsRequired'): j.setdefault(k, []).append('KHR_mesh_quantization')
    t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4)
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(t) + len(out)) + struct.pack('<I4s', len(t), b'JSON') + t + struct.pack('<I4s', len(out), b'BIN\0') + out)


if __name__ == '__main__': shrink(sys.argv[1])
