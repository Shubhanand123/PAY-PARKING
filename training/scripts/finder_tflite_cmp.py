# Compare plate finders as the app runs them (TFLite float32, 1 thread) on the test photos (DET/test, Payals = the 163 test
# plates): plate found (IoU >= 0.5), tight box (IoU >= 0.7), ms per frame (letterbox + model), and the whole chain
# finder -> grown box -> 4-corner model -> reader (the app's TFLite models), straight / turned 20-50 deg / moving.
# usage: finder_tflite_cmp.py DET_DIR name=finder.tflite [name=finder.tflite ...]  (env: CORNERS, READER = the app's .tflite)
import os, sys, json, time, random, re, numpy as np, cv2
os.environ['TF_CPP_MIN_LOG_LEVEL'] = '3'
import tensorflow as tf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
DET = sys.argv[1]; FINDERS = [a.split('=', 1) for a in sys.argv[2:]]; sys.argv = sys.argv[:2]
import yolox_train as Y, corner_train as C
ALPHA = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_'; MX, MY = 0.05, 0.10
STATES = set('AN AP AR AS BR CH CG DD DL DN GA GJ HR HP JK JH KA KL LA LD MP MH MN ML MZ NL OD OR PY PB RJ SK TN TS TG TR UP UK UA WB'.split())
STD = re.compile(r'^([A-Z]{2})(?:0[1-9]|[1-9]\d?)[A-Z]{0,3}\d{4}$')
valid = lambda p: len(p) <= 10 and ((bool(STD.match(p)) and p[:2] in STATES) or bool(re.match(r'^\d{2}BH\d{4}[A-Z]{1,2}$', p)))
def interp(path):
    it = tf.lite.Interpreter(model_path=path, num_threads=1); it.allocate_tensors(); return it, it.get_input_details()[0], it.get_output_details()[0]
def run(m, x):
    it, d, o = m; it.set_tensor(d['index'], x.astype(d['dtype'])); it.invoke(); return it.get_tensor(o['index'])
def find(m, im):
    size = int(m[1]['shape'][1]); lb, _, (r, dx, dy) = Y.letterbox(im, np.zeros((0, 4), np.float32), size)
    rows = run(m, (lb[:, :, ::-1] / 255.0)[None].astype(np.float32)).reshape(-1, 5)
    h, w = im.shape[:2]; return Y.pick(rows[rows[:, 4] >= 0.3], w, h, r, dx, dy)
CORN = interp(os.environ['CORNERS']); READ = interp(os.environ['READER'])
def band_of(im, b):  # PlateScanActivity: box + 12% / 35%, small plates enlarged to 96 px high
    H, W = im.shape[:2]; x1, y1, x2, y2 = b; mx, my = (x2 - x1) * 0.12, (y2 - y1) * 0.35
    g = [max(0, round(x1 - mx)), max(0, round(y1 - my)), min(W, round(x2 + mx)), min(H, round(y2 + my))]
    if g[2] - g[0] <= 16 or g[3] - g[1] <= 8: return None
    band = im[g[1]:g[3], g[0]:g[2]]
    if band.shape[0] < 96: band = cv2.resize(band, (round(band.shape[1] * 96 / band.shape[0]), 96))
    return band
def flat(band):
    x = cv2.resize(band, (160, 80), interpolation=cv2.INTER_AREA if band.shape[1] > 160 else cv2.INTER_LINEAR)
    q = run(CORN, (x[:, :, ::-1] / 255.0)[None].astype(np.float32)).reshape(4, 2) * [band.shape[1], band.shape[0]]
    dst = np.float32([[MX * 128, MY * 64], [(1 - MX) * 128, MY * 64], [(1 - MX) * 128, (1 - MY) * 64], [MX * 128, (1 - MY) * 64]])
    return cv2.warpPerspective(band, cv2.getPerspectiveTransform(q.astype(np.float32), dst), (128, 64), borderMode=cv2.BORDER_REPLICATE)
def read(im):
    p = run(READ, cv2.resize(cv2.cvtColor(im, cv2.COLOR_BGR2RGB), (128, 64))[None]).reshape(10, -1); k = p.argmax(-1)
    t = ''.join(ALPHA[i] for i in k).replace('_', ''); return t, (float(min(p.max(-1)[[ALPHA[i] != '_' for i in k]])) if t else 0.0)
items = Y.load_set('test'); pay = [i for i in items if i[2] == 'payals']
j = json.load(open(os.path.join(DET, 'annotations', 'test.json'))); ims = {i['id']: i for i in j['images']}
plates = [(os.path.join(DET, 'test', ims[a['image_id']]['file_name']), np.array(a['bbox'], np.float32), a['text']) for a in j['annotations']
          if ims[a['image_id']]['source'] == 'payals' and valid(a.get('text', ''))]
random.seed(11); views = {'straight': [], 'turned 20-50 deg': [], 'moving (motion 10 px)': []}
for path, (x, y, w, h), text in plates:
    im = cv2.imread(path); q = np.float32([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]); views['straight'].append((im, text))
    t, _ = C.turn(im, q, random.choice([-1, 1]) * random.uniform(20, 50), random.uniform(-10, 10), random.uniform(-6, 6), 1.6); views['turned 20-50 deg'].append((t, text))
    L = max(2, round(10 * w / 256)); k = np.zeros((L, L), np.float32); k[L // 2] = 1
    k = cv2.warpAffine(k, cv2.getRotationMatrix2D((L / 2 - .5, L / 2 - .5), random.uniform(-25, 25), 1), (L, L))
    views['moving (motion 10 px)'].append((cv2.filter2D(im, -1, k / max(k.sum(), 1e-6)), text))
res = {}
for name, path in FINDERS:
    m = interp(path); r = res[name] = {'file_kb': os.path.getsize(path) // 1024, 'input': int(m[1]['shape'][1])}
    for g, its in (('163 test plates (payals photos)', pay), ('all 1,207 test photos', items)):
        h5 = h7 = 0
        for p, boxes, _ in its:
            b = find(m, cv2.imread(p))
            if b is None: continue
            best = max((Y.iou(b, (x0, y0, x0 + bw, y0 + bh)) for x0, y0, bw, bh in boxes), default=0); h5 += best >= .5; h7 += best >= .7
        r[g] = {'found': h5 / len(its), 'tight': h7 / len(its)}
        print(f'{name:12s} {g:34s} found {h5 / len(its):6.1%} | tight {h7 / len(its):6.1%}', flush=True)
    frames = [cv2.imread(p) for p, _, _ in items[:200]]; find(m, frames[0]); t0 = time.perf_counter()
    for f in frames: find(m, f)
    r['ms_per_frame_1_thread'] = (time.perf_counter() - t0) / len(frames) * 1000
    print(f'{name:12s} speed: {r["ms_per_frame_1_thread"]:.2f} ms per frame (1 thread, letterbox + model, this CPU)', flush=True)
    for v, its in views.items():
        ex = n95 = w95 = 0
        for im, truth in its:
            b = find(m, im); bd = band_of(im, b) if b is not None else None
            if bd is None: continue
            t, c = read(flat(bd)); ex += t == truth
            if valid(t) and c >= .95: n95 += 1; w95 += t != truth
        N = len(its); r[f'chain {v}'] = {'exact': ex / N, 'taken95': n95 / N, 'wrong95': w95}
        print(f'{name:12s} chain {v:24s} exact {ex / N:6.1%} | 95%+ sure: taken {n95 / N:5.1%}, wrong {w95}  ({N} plates)', flush=True)
json.dump(res, open(os.environ.get('OUT', 'finder_tflite_cmp.json'), 'w'), indent=1)
