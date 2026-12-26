#!/bin/sh
# Assemble the pages that share files. Usage: build.sh OUT  (makes OUT/site and OUT/phone-old)
set -e; O=$1; M=$(cd "$(dirname "$0")"; pwd); rm -rf $O/site $O/phone-old; mkdir -p $O/site/img $O/phone-old
F=$M/first-page; cp $F/app.js $F/style.css $F/jakarta.woff2 $F/saira.woff2 $M/phone/phones.js $M/phone/phones.css $M/site/* $O/site/
cp $F/img/v_*.webp $F/img/s2.webp $F/img/skc.svg $M/phone/img/s2q_a.webp $O/site/img/
cp $M/phone-old/index.html $O/phone-old/
# A = commit 078b7c9, B = commit 8df55d0, exactly as shown to the owner; only the 1 to 5 switch is hidden
for v in a:078b7c9 b:8df55d0; do d=$O/phone-old/${v%:*}; mkdir -p $d; git -C $M archive ${v#*:} . | tar x -C $d --strip-components=1 first-page 2>/dev/null; rm -f $d/*.ttf
 sed -i 's#</head>#<style>\#pick,.pick>span{display:none!important}.view{margin:0 auto!important}</style></head>#;s#<title>.*</title>#<title>PARKER phone, earlier design</title>#' $d/index.html
 cd $d; rm -f archivo.woff2; for i in img/*; do b=$(basename $i); case $b in s2m.webp|m1_*|q_*|v_*|skc.svg|s2.webp) ;; *) rm $i;; esac; done; cd - >/dev/null; done
