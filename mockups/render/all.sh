q=$1; shift; for a in "$@"; do set -- $a; v/bin/python $1.py $q ${2:-l} > log_$1${2} 2>&1 || true; grep -hE "Error|^  File" log_$1${2}; done
