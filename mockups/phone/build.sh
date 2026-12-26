#!/bin/sh
# assemble the phone page: node/publish copy
S=/tmp/claude-0/-home-claude/90404c21-b6a2-53f9-9505-011382028cd2/scratchpad; M=/home/claude/pay-parking/mockups
mkdir -p $S/ph/img; cp $M/phone/*.html $M/phone/*.js $M/phone/*.css $M/first-page/app.js $M/first-page/style.css $M/first-page/*.woff2 $S/ph/; cp $M/phone/img/*.webp $M/first-page/img/v_*.webp $M/first-page/img/s2.webp $M/first-page/img/skc.svg $S/ph/img/
