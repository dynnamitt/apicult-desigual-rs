OUT ?= target/www-preview
RADIUS ?= 2
# The units demo wants a roomier board to walk around on than the SVG/terrain
# previews need, so it gets its own radius knob.
UNITS_RADIUS ?= 4
# The crawler animates one cell at a time, so a smaller board reads better and
# keeps each hex big enough to see the fan step.
CRAWLER_RADIUS ?= 3
# Rings of cells per chunk on the chunk treadmill page.
STREAM_CHUNK_RADIUS ?= 3
# Rings of cells per face chunk on the football globe page.
GLOBE_CHUNK_RADIUS ?= 3
PAD ?= 0.6
SHORT_SHA ?= $(shell git rev-parse --short HEAD 2>/dev/null || echo local)

# Random u32 seed, fresh per make invocation. Override with `make HSEED=N ...`.
# Feeds the SVG previews and the v1 JSON payload (grid + welded mesh stay
# in sync). The terrain demo picks its own per-mesh seeds in-browser.
HSEED  := $(shell od -An -N4 -tu4 /dev/urandom | tr -d ' ')

# $(call EXPORT,<format>,<dst>,<seed>) — empty <format> means default plain SVG; <seed> defaults to HSEED
EXPORT = cargo run -q --example geo_export --release -- $(RADIUS) $(PAD) --seed $(or $(3),$(HSEED)) $(if $(1),--format $(1)) > $(2)
# $(call RENDER,<src>,<dst>) — templates the short SHA into an HTML file
RENDER = sed "s|__SHA__|$(SHORT_SHA)|g" $(1) > $(2)
# $(call RENDER_UNITS,<src>,<dst>) — same, with the units demo's own radius
RENDER_UNITS = sed -e "s|__SHA__|$(SHORT_SHA)|g" -e "s|__UNITS_RADIUS__|$(UNITS_RADIUS)|g" $(1) > $(2)
# $(call RENDER_CRAWLER,<src>,<dst>) — same, with the crawler's own radius
RENDER_CRAWLER = sed -e "s|__SHA__|$(SHORT_SHA)|g" -e "s|__CRAWLER_RADIUS__|$(CRAWLER_RADIUS)|g" $(1) > $(2)
# $(call RENDER_STREAM,<src>,<dst>) — same, with the treadmill's chunk radius
RENDER_STREAM = sed -e "s|__SHA__|$(SHORT_SHA)|g" -e "s|__STREAM_CHUNK_RADIUS__|$(STREAM_CHUNK_RADIUS)|g" $(1) > $(2)
# $(call RENDER_GLOBE,<src>,<dst>) — same, with the globe's chunk radius
RENDER_GLOBE = sed -e "s|__SHA__|$(SHORT_SHA)|g" -e "s|__GLOBE_CHUNK_RADIUS__|$(GLOBE_CHUNK_RADIUS)|g" $(1) > $(2)
# $(call ENSURE,<cmd>,<install-recipe>) — short-circuit if <cmd> is on PATH;
# otherwise print a notice and run <install-recipe> to install it. Use as the
# first `@`-prefixed line of a recipe (each recipe line runs in its own shell).
ENSURE = command -v $(1) >/dev/null 2>&1 || { echo ">> $(1) not found — installing via: $(2)"; $(2); }

# Front-end assets, split by which page needs them. All pages share the
# stylesheet, the sidebar binder and the helpers (welding, seeds, canvas).
COMMON_WEB   = web/demo.css web/hex-controls.js web/weld.js web/seed.js web/page-nav.js web/three-weld.js web/canvas.js
UNITS_WEB    = web/hex-units-scene.js web/hex-units-grid.js
# The crawler routes with the units page's graph, so it ships that module too.
CRAWLER_WEB  = web/hex-crawler-scene.js web/hex-crawler-board.js web/hex-crawler-walk.js web/hex-units-grid.js
STREAM_WEB   = web/hex-stream-scene.js web/hex-stream.js
# The globe reuses the treadmill's chunk helpers (seam grouping, chunk lattice).
GLOBE_WEB    = web/hex-globe-scene.js web/hex-globe.js web/hex-stream.js
# The bevel page applies the treadmill's seam draw rule.
BEVEL_WEB    = web/hex-bevel-scene.js web/hex-bevel.js web/hex-stream.js

build:
	cargo build

test: test-js
	cargo test
	cargo test --features wasm wasm::

# Pure-JS units: the weld helper and the units demo's pathfinding, neither of
# which needs a browser or a wasm build.
test-js:
	node --test web/*.test.mjs

prep:
	@mkdir -p $(OUT)

svg-plain: prep
	$(call EXPORT,,$(OUT)/apicult-desigual.svg)

svg-rich: prep
	$(call EXPORT,svg-rich,$(OUT)/apicult-desigual-rich.svg)

json-v1: prep
	$(call EXPORT,json-v1,$(OUT)/apicult-desigual.json)

wasm: prep
	@$(call ENSURE,wasm-pack,cargo install wasm-pack)
	wasm-pack build --target web --out-dir web/pkg --features wasm
	@mkdir -p $(OUT)/pkg
	cp web/pkg/apicult_desigual.js web/pkg/apicult_desigual_bg.wasm $(OUT)/pkg/
	@if [ -f web/pkg/apicult_desigual.d.ts ]; then cp web/pkg/apicult_desigual.d.ts $(OUT)/pkg/; fi

preview-html: prep
	$(call RENDER,web/svg-preview.html,$(OUT)/svg-preview.html)
	cp web/page-nav.js web/canvas.js $(OUT)/

units-html: prep
	$(call RENDER_UNITS,web/hex-units.html,$(OUT)/hex-units.html)
	cp $(COMMON_WEB) $(UNITS_WEB) $(OUT)/

crawler-html: prep
	$(call RENDER_CRAWLER,web/hex-crawler.html,$(OUT)/hex-crawler.html)
	cp $(COMMON_WEB) $(CRAWLER_WEB) $(OUT)/

stream-html: prep
	$(call RENDER_STREAM,web/hex-stream.html,$(OUT)/index.html)
	cp $(COMMON_WEB) $(STREAM_WEB) $(OUT)/

globe-html: prep
	$(call RENDER_GLOBE,web/hex-globe.html,$(OUT)/hex-globe.html)
	cp $(COMMON_WEB) $(GLOBE_WEB) $(OUT)/

bevel-html: prep
	$(call RENDER,web/hex-bevel.html,$(OUT)/hex-bevel.html)
	cp $(COMMON_WEB) $(BEVEL_WEB) $(OUT)/

# Regenerate docs/guide.html from docs/guide/guide.tmpl.html (stdlib Python only).
guide:
	python3 docs/guide/gen.py --logo docs/logo.svg

guide-html: prep
	cp docs/guide.html $(OUT)/guide.html
	cp web/page-nav.js $(OUT)/

serve: preview
	cd $(OUT); python3 -m http.server

preview: svg-plain svg-rich json-v1 wasm preview-html units-html crawler-html stream-html globe-html bevel-html guide-html
	@echo "preview built in $(OUT)/ (seed=$(HSEED), radius=$(RADIUS), units_radius=$(UNITS_RADIUS), crawler_radius=$(CRAWLER_RADIUS), stream_chunk_radius=$(STREAM_CHUNK_RADIUS), globe_chunk_radius=$(GLOBE_CHUNK_RADIUS))"

.PHONY: build test test-js prep svg-plain svg-rich json-v1 wasm preview-html units-html crawler-html stream-html globe-html bevel-html guide guide-html preview serve
