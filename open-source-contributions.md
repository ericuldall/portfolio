---
# This page moved into the homepage. The stub keeps old links working: a 0 s meta refresh for browsers without
# JavaScript, an inline location.replace that also carries an incoming fragment through FORWARD (added first in <head>
# by transformPageData in .vitepress/config.mts), and Forward.vue's replace for SPA visits.
layout: forward
title: Open source
description: "Open source now lives on the homepage, at the oiler on the bench."
forward: /#open-source
forwardText: "Open source now lives on the homepage, at the oiler on the bench."
forwardLink: Go to Open source
head:
  - - meta
    - http-equiv: refresh
      content: 0; url=/#open-source
  - - link
    - rel: canonical
      href: https://ericuldall.com/
  - - meta
    - name: robots
      content: noindex, follow
---
