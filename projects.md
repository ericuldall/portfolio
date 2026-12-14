---
# This page moved into the homepage. The stub keeps old links working: a 0 s meta refresh for browsers without
# JavaScript, an inline location.replace that also carries an incoming fragment through FORWARD (added first in <head>
# by transformPageData in .vitepress/config.mts), and Forward.vue's replace for SPA visits.
layout: forward
title: Work
description: "My work now lives on the homepage, one part of the movement at a time."
forward: /#frozen-crow
forwardText: "My work now lives on the homepage, one part of the movement at a time."
forwardLink: Start with Frozen Crow
head:
  - - meta
    - http-equiv: refresh
      content: 0; url=/#frozen-crow
  - - link
    - rel: canonical
      href: https://ericuldall.com/
  - - meta
    - name: robots
      content: noindex, follow
---
