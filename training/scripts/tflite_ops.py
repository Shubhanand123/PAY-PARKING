# Op versions inside .tflite files. The app's TFLite is 2.16.1: a model with a newer op version than the app supports fails
# on the POS with "Cannot create interpreter". usage: tflite_ops.py NEW.tflite --ref WORKING1.tflite [WORKING2.tflite ...]
# Exit code 1 if NEW uses an op not in the references, or a higher version than the highest working one.
import sys
from tensorflow.lite.python import schema_py_generated as S
def ops(path):
    m = S.Model.GetRootAsModel(bytearray(open(path, 'rb').read()), 0); names = {v: k for k, v in S.BuiltinOperator.__dict__.items() if not k.startswith('_')}
    out = {}
    for i in range(m.OperatorCodesLength()):
        oc = m.OperatorCodes(i); code = max(oc.BuiltinCode(), oc.DeprecatedBuiltinCode())
        name = names.get(code, str(code)) if code != S.BuiltinOperator.CUSTOM else 'CUSTOM:' + oc.CustomCode().decode()
        out[name] = max(out.get(name, 0), oc.Version())
    return out
args = sys.argv[1:]; new = args[0]; refs = args[args.index('--ref') + 1:] if '--ref' in args else []
n = ops(new); ref = {}
for r in refs:
    for k, v in ops(r).items(): ref[k] = max(ref.get(k, 0), v)
bad = 0
print(f'{"op":28s} {"new":>4s} {"working max":>11s}')
for k in sorted(n):
    ok = k in ref and n[k] <= ref[k]
    if k == 'CONV_2D' and n[k] > 1: ok = False
    if k == 'FULLY_CONNECTED' and n[k] > 5: ok = False
    bad += not ok
    print(f'{k:28s} {n[k]:4d} {ref.get(k, "-")!s:>11s} {"" if ok else "  <-- NOT OK"}')
print('RESULT:', 'OK' if not bad else f'{bad} op(s) not safe for the app'); sys.exit(1 if bad else 0)
