<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { tokenize } from '../highlight'

const props = defineProps<{ code: string[]; line: number; visited: Set<number> }>()
const scroller = ref<HTMLElement>()

watch(() => props.line, async () => {
  await nextTick()
  const box = scroller.value
  const active = box?.querySelector<HTMLElement>('li.active')
  if (!box || !active) return
  const top = active.offsetTop - box.clientHeight / 2 + active.clientHeight / 2
  box.scrollTo({ top: Math.max(0, top) })
}, { immediate: true })
</script>

<template>
  <section class="panel code-panel" aria-label="Java source">
    <div class="panel-head"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span>Main.java · Java 25</span></div>
    <div ref="scroller" class="code-scroll">
      <ol class="code">
        <li v-for="(text, index) in code" :key="index"
            :class="{ active: line === index + 1, past: visited.has(index + 1) && line !== index + 1 }"
            :aria-current="line === index + 1 ? 'step' : undefined">
          <span class="ln" aria-hidden="true">{{ index + 1 }}</span>
          <code><span v-for="(tok, i) in tokenize(text)" :key="i" :class="tok.kind ? 'tk-' + tok.kind : undefined">{{ tok.text }}</span><template v-if="!text">&#8203;</template></code>
        </li>
      </ol>
    </div>
  </section>
</template>
