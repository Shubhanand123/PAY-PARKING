#!/bin/bash
# Runpod round (29 Nov 2026): smaller, faster plate finder. YOLOX-nano fine-tuned at 160 x 160 from the 224 finder
# (fully convolutional: same weights, smaller input). Run by pod_boot.sh with JOB=finder160 SKIP_OCR=1.
# Export, TFLite conversion and all tests against the 224 finder are done afterwards on a CPU.
A=${A:-/workspace}; cd $A; P=$A/scripts; M=$A/repo/training/models
log() { echo "$(date +%H:%M:%S) $*" | tee -a $A/night.log; }
log "setup"
pip install -q opencv-python-headless loguru thop tabulate psutil onnx pycocotools >> setup.log 2>&1 || log "pip FAILED"
python -c "import torch; print('torch', torch.__version__, torch.cuda.get_device_name(0))" 2>&1 | tee -a night.log
NC=$(nproc); log "cpus $NC"
log "finder 160 fine-tune (from the 224 finder)"
SIZE=160 YOLOX_SRC=$A/yolox_src WEIGHTS=$A/weights/yolox_nano.pth INIT=$M/finder_yolox224.pt LR_SCALE=${LR_SCALE:-0.5} BS=64 WORKERS=$((NC > 24 ? 24 : NC)) \
  python -u $P/yolox_train.py $A/det $A/runs/finder ${FINDER_EPOCHS:-60} > finder.log 2>&1 || log "finder FAILED"
log "finder done: $(grep '^epoch' finder.log | tail -1)"
log "ALL DONE"
