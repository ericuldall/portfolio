---
# This page moved into the homepage. The stub keeps old links working: a 0 s meta refresh for browsers without
# JavaScript, an inline location.replace that also carries an incoming fragment through FORWARD (added first in <head>
# by transformPageData in .vitepress/config.mts), and Forward.vue's replace for SPA visits.
layout: forward
title: About
description: "My history now lives on the homepage, on the service card at the end of the bench."
forward: /#history
forwardText: "My history now lives on the homepage, on the service card at the end of the bench."
forwardLink: Go to the service record
head:
  - - meta
    - http-equiv: refresh
      content: 0; url=/#history
  - - link
    - rel: canonical
      href: https://ericuldall.com/
  - - meta
    - name: robots
      content: noindex, follow
---
