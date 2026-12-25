# YOLOX finder .pt -> ONNX -> TFLite float32 (onnx2tf, NHWC input, no quantisation: compressed/dynamic-range ops fail on the
# POS's TFLite 2.16 with "Cannot create interpreter"), then checks that TFLite gives the same boxes as ONNX.
# usage: SIZE=160 finder_tflite.py finder_best.pt OUT_DIR NAME     -> OUT_DIR/NAME.onnx, OUT_DIR/NAME.tflite
import os, sys, glob, shutil, subprocess, numpy as np, torch
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
PT, OUT, NAME = sys.argv[1:4]; os.makedirs(OUT, exist_ok=True)
sys.argv = sys.argv[:1]
import yolox_train as Y
m = Y.Finder(); m.load_state_dict(torch.load(PT, map_location='cpu')); m.eval(); m.m.head.decode_in_inference = True
onnx_path = os.path.join(OUT, NAME + '.onnx')
torch.onnx.export(m, torch.zeros(1, 3, Y.SIZE, Y.SIZE), onnx_path, input_names=['images'], output_names=['boxes'], opset_version=17, dynamo=False)
work = os.path.join(OUT, 'onnx2tf_' + NAME)
subprocess.run(['onnx2tf', '-i', onnx_path, '-o', work, '-nuo'], check=True, stdout=subprocess.DEVNULL)
f32 = [p for p in glob.glob(os.path.join(work, '*_float32.tflite'))][0]
shutil.copy(f32, os.path.join(OUT, NAME + '.tflite'))
import onnxruntime as ort, tensorflow as tf
o = ort.InferenceSession(onnx_path, providers=['CPUExecutionProvider'])
it = tf.lite.Interpreter(model_path=os.path.join(OUT, NAME + '.tflite'), num_threads=1); it.allocate_tensors()
d = it.get_input_details()[0]; od = it.get_output_details()[0]
print('tflite input', d['shape'], d['dtype'], '| output', od['shape'], '| size', os.path.getsize(os.path.join(OUT, NAME + '.tflite')) // 1024, 'KB')
rng = np.random.RandomState(0); md = 0
for _ in range(5):
    x = rng.rand(1, Y.SIZE, Y.SIZE, 3).astype(np.float32)
    a = o.run(None, {'images': x.transpose(0, 3, 1, 2)})[0]; it.set_tensor(d['index'], x); it.invoke(); b = it.get_tensor(od['index'])
    md = max(md, float(np.abs(a.reshape(-1) - b.reshape(-1)).max()))
print('max difference onnx vs tflite:', md)
