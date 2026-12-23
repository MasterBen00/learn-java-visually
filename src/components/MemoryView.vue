<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { isRef, show } from '../lessons/engine'
import type { Scene, Val } from '../lessons/engine'

const props = defineProps<{ scene: Scene }>()
const root = ref<HTMLElement>()
const paths = ref<{ d: string; fresh: boolean }[]>([])
const size = ref({ w: 0, h: 0 })

const changed = computed(() => new Set(props.scene.changed))
const multiThread = computed(() => props.scene.stacks.length > 1)
const hasPanels = computed(() => props.scene.panels.length > 0)

const isChanged = (key: string) => changed.value.has(key)
const label = (value: Val) => (isRef(value) ? '' : show(value))
const isNull = (value: Val) => value === null

/** Draw an arrow from every reference dot to the object it points at. */
function layout() {
  const box = root.value
  if (!box) return
  const origin = box.getBoundingClientRect()
  size.value = { w: origin.width, h: origin.height }
  const next: { d: string; fresh: boolean }[] = []
  for (const dot of box.querySelectorAll<HTMLElement>('[data-to]')) {
    const target = box.querySelector<HTMLElement>(`[data-obj="${CSS.escape(dot.dataset.to!)}"]`)
    if (!target) continue
    const a = dot.getBoundingClientRect()
    const b = target.getBoundingClientRect()
    const sx = a.left + a.width / 2 - origin.left
    const sy = a.top + a.height / 2 - origin.top
    const left = b.left - origin.left, right = b.right - origin.left
    const top = b.top - origin.top, bottom = b.bottom - origin.top
    let d: string
    if (left >= sx + 14) {
      const ex = left - 2, ey = top + 16
      const c = Math.max(30, (ex - sx) / 2)
      d = `M${sx},${sy} C${sx + c},${sy} ${ex - c},${ey} ${ex},${ey}`
    } else if (right <= sx - 14) {
      const ex = right + 2, ey = top + 16
      const c = Math.max(30, (sx - ex) / 2)
      d = `M${sx},${sy} C${sx - c},${sy} ${ex + c},${ey} ${ex},${ey}`
    } else {
      const below = top > sy
      const ex = Math.min(Math.max(sx, left + 18), right - 18)
      const ey = below ? top - 2 : bottom + 2
      const c = Math.max(24, Math.abs(ey - sy) / 2)
      d = below
        ? `M${sx},${sy} C${sx + 36},${sy + c} ${ex},${ey - c} ${ex},${ey}`
        : `M${sx},${sy} C${sx + 36},${sy - c} ${ex},${ey + c} ${ex},${ey}`
    }
    next.push({ d, fresh: dot.dataset.fresh === '1' })
  }
  paths.value = next
}

let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(() => layout())
  if (root.value) observer.observe(root.value)
  window.addEventListener('resize', layout)
  layout()
})
onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('resize', layout)
})
watch(() => props.scene, async () => { await nextTick(); layout() }, { deep: false })
</script>

<template>
  <section class="panel" aria-label="Runtime model">
    <div class="panel-head">
      <span>Runtime model</span>
      <span class="legend"><i aria-hidden="true"></i>changed this step</span>
    </div>
    <div ref="root" class="mem" :class="{ 'threads-3': scene.stacks.length > 2 }">
      <svg class="arrows" :viewBox="`0 0 ${size.w} ${size.h}`" :width="size.w" :height="size.h" aria-hidden="true">
        <defs>
          <marker id="head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" style="fill: var(--a2); stroke: none; opacity: 1" />
          </marker>
          <marker id="head-fresh" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" style="fill: var(--a3); stroke: none; opacity: 1" />
          </marker>
        </defs>
        <path v-for="(p, i) in paths" :key="i" :d="p.d" :class="{ fresh: p.fresh }" :marker-end="p.fresh ? 'url(#head-fresh)' : 'url(#head)'" />
      </svg>

      <div class="mem-grid">
        <div>
          <div class="mem-col-title"><span>{{ multiThread ? 'Thread stacks' : 'Stack' }}</span><span>top ↑</span></div>
          <div class="stacks">
            <div v-for="stack in scene.stacks" :key="stack.thread" class="thread">
              <div v-if="multiThread" class="thread-name" :class="{ idle: !stack.frames.length }">{{ stack.thread }}</div>
              <div v-if="stack.note && !stack.frames.length" class="thread-note" :class="{ chg: isChanged('t:' + stack.thread) }">{{ stack.note }}</div>
              <div v-for="(frame, fi) in [...stack.frames].reverse()" :key="frame.key" class="frame"
                   :class="{ top: fi === 0, chg: isChanged(frame.key) }">
                <div class="frame-head"><span>{{ frame.name }}</span><small v-if="fi === 0">{{ stack.state ?? 'running' }}</small></div>
                <div v-if="!frame.vars.length" class="frame-empty">no locals yet</div>
                <div v-for="cell in frame.vars" :key="cell.name" class="row" :class="{ chg: isChanged(frame.key + '.' + cell.name) }">
                  <span class="k">{{ cell.name }}</span>
                  <span v-if="isRef(cell.value)" class="v"><span class="ref-dot" :data-to="cell.value.ref" :data-fresh="isChanged(frame.key + '.' + cell.name) || isChanged(frame.key) ? '1' : '0'" :title="'→ ' + cell.value.ref"></span></span>
                  <span v-else class="v" :class="{ null: isNull(cell.value) }">{{ label(cell.value) }}</span>
                </div>
              </div>
              <div v-if="!stack.frames.length && !stack.note" class="thread-note">empty</div>
            </div>
          </div>
        </div>

        <div>
          <div class="mem-col-title"><span>Heap</span><span>shared</span></div>
          <div class="regions">
            <div v-for="region in scene.regions" :key="region.name" class="region">
              <div v-if="scene.regions.length > 1 || region.hint" class="region-head"><span>{{ region.name }}</span><em v-if="region.hint">{{ region.hint }}</em></div>
              <div v-if="!region.objs.length" class="region-empty">empty</div>
              <div class="objs">
                <div v-for="obj in region.objs" :key="obj.id" class="obj" :data-obj="obj.id"
                     :class="[obj.tone, { chg: isChanged('o:' + obj.id) }]">
                  <div class="obj-head"><span>{{ obj.type }}</span><span v-if="obj.id.startsWith('@')" class="id">{{ obj.id }}</span></div>
                  <div v-if="obj.note" class="obj-note">{{ obj.note }}</div>
                  <template v-if="obj.kind === 'array'">
                    <div v-if="!obj.cells.length" class="cells-empty">length 0</div>
                    <div v-else class="cells">
                      <div v-for="cell in obj.cells" :key="cell.name" class="cell" :class="{ chg: isChanged('o:' + obj.id + '.' + cell.name) }">
                        <span class="i">{{ cell.name }}</span>
                        <span v-if="isRef(cell.value)" class="v"><span class="ref-dot" :data-to="cell.value.ref" :data-fresh="isChanged('o:' + obj.id + '.' + cell.name) ? '1' : '0'"></span></span>
                        <span v-else class="v" :class="{ null: isNull(cell.value) }">{{ label(cell.value) }}</span>
                      </div>
                    </div>
                  </template>
                  <template v-else>
                    <div v-for="cell in obj.cells" :key="cell.name" class="row" :class="{ chg: isChanged('o:' + obj.id + '.' + cell.name) }">
                      <span class="k">{{ cell.name }}</span>
                      <span v-if="isRef(cell.value)" class="v"><span class="ref-dot" :data-to="cell.value.ref" :data-fresh="isChanged('o:' + obj.id + '.' + cell.name) ? '1' : '0'"></span></span>
                      <span v-else class="v" :class="{ null: isNull(cell.value) }">{{ label(cell.value) }}</span>
                    </div>
                  </template>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-if="hasPanels" class="side-panels">
        <div v-for="p in scene.panels" :key="p.title" class="side-panel" :class="{ chg: isChanged('p:' + p.title) }">
          <h4>{{ p.title }}</h4>
          <ul><li v-for="(row, i) in p.rows" :key="i">{{ row }}</li></ul>
        </div>
      </div>
    </div>
  </section>
</template>
