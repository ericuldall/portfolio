---
# This page moved into the homepage. The stub keeps old links working: a 0 s meta refresh for browsers without
# JavaScript, an inline location.replace that also carries an incoming fragment through FORWARD (added first in <head>
# by transformPageData in .vitepress/config.mts), and Forward.vue's replace for SPA visits.
layout: forward
title: Materials
description: "The tools I use are listed once, at the end of the homepage."
forward: /#materials
forwardText: "The tools I use are listed once, at the end of the homepage."
forwardLink: Go to Materials
head:
  - - meta
    - http-equiv: refresh
      content: 0; url=/#materials
  - - link
    - rel: canonical
      href: https://ericuldall.com/
  - - meta
    - name: robots
      content: noindex, follow
---
