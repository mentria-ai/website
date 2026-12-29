---
layout: base.njk
pagination:
  data: locales
  size: 1
  alias: locale
permalink: "{{ locale.pathPrefix }}/learn/format/index.html"
templateEngineOverride: njk,md
eleventyComputed:
  lang: "{{ locale.code }}"
  title: "{{ 'learn.format_link' | t: locale.code }}"
  description: "{{ 'learn.format_desc' | t: locale.code }}"
localeReload: true
siteFoot: true
---

<section class="hero" style="padding-top:1rem;">
  <p class="eyebrow eyebrow--crumbs"><a class="eyebrow__link" href="{{ locale.pathPrefix }}/" aria-label="{{ 'nav.home' | t }}">~</a><span class="eyebrow__sep">/</span><a class="eyebrow__link" href="{{ locale.pathPrefix }}/learn/">learn</a><span class="eyebrow__sep">/</span><span class="eyebrow__current">format</span></p>
  <h1>{{ "learn.format_link" | t }}</h1>
  <p>{{ "learn.format_intro" | t }}</p>
</section>

<link rel="stylesheet" href="/assets/css/learn.css?v={{ buildHash }}">

<div class="prose learn-format">

{% include "pack-format/" + locale.code + ".md" %}

</div>
