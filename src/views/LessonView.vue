<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { lessons, lessonById } from '../lessons'
import CodePanel from '../components/CodePanel.vue'
import MemoryView from '../components/MemoryView.vue'
import QuizCard from '../components/QuizCard.vue'
import RaceExperiment from '../components/RaceExperiment.vue'
import { completed, markDone, remember } from '../progress'

const props = defineProps<{ id: string }>()
const route = useRoute()
const router = useRouter()

const lesson = computed(() => lessonById(props.id)!)
const position = computed(() => lessons.findIndex(item => item.id === props.id))
const nextLesson = computed(() => lessons[position.value + 1])
const prevLesson = computed(() => lessons[position.value - 1])
const raceLesson = computed(() => props.id === 'race-condition')
const showExperiment = computed(() =>
  raceLesson.value && route.query.view !== 'walkthrough' && route.query.step === undefined,
)

const clamp = (n: number) => Math.min(Math.max(n, 0), lesson.value.steps.length - 1)
const stepFromQuery = () => {
  const value = Number(route.query.step)
  return Number.isInteger(value) ? clamp(value - 1) : 0
}

const index = ref(stepFromQuery())
const answers = ref<Record<number, number>>({})
const playing = ref(false)
const speed = ref(1)
let timer: number | undefined

const step = computed(() => lesson.value.steps[index.value])
const isLast = computed(() => index.value === lesson.value.steps.length - 1)
const visited = computed(() => new Set(lesson.value.steps.slice(0, index.value).map(item => item.line)))
const prevOutput = computed(() => (index.value > 0 ? lesson.value.steps[index.value - 1].scene.output.length : 0))

function go(target: number) {
  index.value = clamp(target)
}
const next = () => { if (!isLast.value) go(index.value + 1); else stop() }
const prev = () => go(index.value - 1)
const reset = () => { stop(); answers.value = {}; go(0) }

function stop() {
  playing.value = false
  window.clearTimeout(timer)
}
function schedule() {
  window.clearTimeout(timer)
  if (!playing.value) return
  // Pause on a prediction quiz until it has been answered.
  if (step.value.quiz && answers.value[index.value] === undefined) return
  timer = window.setTimeout(() => {
    if (isLast.value) return stop()
    next()
    schedule()
  }, 2600 / speed.value)
}
function togglePlay() {
  if (playing.value) return stop()
  if (isLast.value) go(0)
  playing.value = true
  schedule()
}
function pick(choice: number) {
  answers.value = { ...answers.value, [index.value]: choice }
  schedule()
}

watch(index, value => {
  if (showExperiment.value) return
  router.replace({ query: {
    ...(raceLesson.value ? { view: 'walkthrough' } : {}),
    ...(value ? { step: value + 1 } : {}),
  } })
})
watch(() => props.id, () => {
  stop()
  answers.value = {}
  index.value = stepFromQuery()
})
watch(() => route.query.step, () => {
  const fromUrl = stepFromQuery()
  if (fromUrl !== index.value) index.value = fromUrl
})
watch(showExperiment, active => { if (active) stop() })
watch([lesson, showExperiment, index], ([current, experiment, position]) => {
  remember(current.id, position + 1, experiment ? 'experiment' : undefined)
  if (!experiment && isLast.value) markDone(current.id)
}, { immediate: true })
watch(lesson, value => { document.title = `${value.title} · Java, visually` }, { immediate: true })

function onKey(event: KeyboardEvent) {
  if (showExperiment.value) return
  const target = event.target as HTMLElement | null
  if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return
  if (event.altKey || event.ctrlKey || event.metaKey) return
  if (event.key === 'ArrowRight' || event.key === 'j') { stop(); next(); event.preventDefault() }
  else if (event.key === 'ArrowLeft' || event.key === 'k') { stop(); prev(); event.preventDefault() }
  // Space on a focused button, link or <summary> activates it instead of toggling playback.
  else if (event.key === ' ' && !target?.closest('button, a[href], summary, [role="button"]')) { togglePlay(); event.preventDefault() }
  else if (event.key === 'Home') { stop(); go(0); event.preventDefault() }
  else if (event.key === 'End') { stop(); go(lesson.value.steps.length - 1); event.preventDefault() }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => { window.removeEventListener('keydown', onKey); stop() })
</script>

<template>
  <main class="wrap lesson-page">
    <nav class="crumbs" aria-label="Breadcrumb">
      <RouterLink to="/">All lessons</RouterLink><span aria-hidden="true">/</span><span>{{ lesson.track }}</span>
    </nav>
    <div class="lesson-title">
      <h1>{{ lesson.title }}</h1>
      <span class="pill" :class="lesson.level">{{ lesson.level }}</span>
    </div>
    <p class="lesson-sub">{{ lesson.summary }}</p>

    <nav v-if="raceLesson" class="race-actions race-nav" aria-label="Race condition lesson view">
      <RouterLink :to="{ name: 'lesson', params: { id }, query: {} }" class="btn"
                  :class="{ 'btn-primary': showExperiment }" :aria-current="showExperiment ? 'page' : undefined">Experiment</RouterLink>
      <RouterLink :to="{ name: 'lesson', params: { id }, query: { view: 'walkthrough' } }" class="btn"
                  :class="{ 'btn-primary': !showExperiment }" :aria-current="!showExperiment ? 'page' : undefined">Walkthrough</RouterLink>
    </nav>
    <template v-if="showExperiment">
      <RaceExperiment />
      <nav class="race-actions race-nav" aria-label="Lesson navigation">
        <RouterLink v-if="prevLesson" class="btn" :to="{ name: 'lesson', params: { id: prevLesson.id } }">
          ← {{ prevLesson.title }}
        </RouterLink>
        <RouterLink v-if="nextLesson && completed.includes(lesson.id)" class="btn btn-primary"
                    :to="{ name: 'lesson', params: { id: nextLesson.id } }">Next lesson →</RouterLink>
      </nav>
    </template>
    <template v-else>
    <div class="stage">
      <div class="stage-left">
        <section class="panel narration o-narr" aria-live="polite" aria-atomic="true">
          <div class="narr-meta"><b>Step {{ index + 1 }}/{{ lesson.steps.length }}</b><span>line {{ step.line }}</span></div>
          <h2>{{ step.title }}</h2>
          <p>{{ step.text }}</p>
          <QuizCard v-if="step.quiz" :key="lesson.id + index" :quiz="step.quiz" :picked="answers[index]" @pick="pick" />
        </section>
        <CodePanel class="o-code" :code="lesson.code" :line="step.line" :visited="visited" />
        <section class="panel console o-cons" aria-label="Console output">
          <div class="panel-head"><span>Console</span><span>{{ step.scene.output.length }} line{{ step.scene.output.length === 1 ? '' : 's' }}</span></div>
          <pre><span class="prompt">$ java Main.java</span><template v-for="(text, i) in step.scene.output" :key="i">
<span :class="{ new: i >= prevOutput }">{{ text }}</span></template></pre>
        </section>
      </div>

      <div class="stage-right">
        <MemoryView class="o-mem" :scene="step.scene" />

        <div class="o-extra">
          <section v-if="isLast" class="panel finish">
            <div>
              <h3>Lesson complete</h3>
              <p v-if="nextLesson">Up next: {{ nextLesson.title }}. {{ nextLesson.summary }}</p>
              <p v-else>That was the last lesson. Nice work.</p>
            </div>
            <span class="spacer"></span>
            <button type="button" class="btn" @click="reset">Replay</button>
            <RouterLink v-if="nextLesson" class="btn btn-primary" :to="{ name: 'lesson', params: { id: nextLesson.id } }">Next lesson →</RouterLink>
            <RouterLink v-else class="btn btn-primary" to="/">All lessons</RouterLink>
          </section>
          <details class="panel about">
            <summary>What this model simplifies</summary>
            <p>{{ lesson.simplifies }}</p>
            <p>Reference: <a :href="lesson.reference.url" target="_blank" rel="noopener noreferrer">{{ lesson.reference.label }}</a></p>
          </details>
          <p class="kbd-hint"><kbd>←</kbd> <kbd>→</kbd> step · <kbd>Space</kbd> play/pause · <kbd>Home</kbd> <kbd>End</kbd> jump
            <template v-if="prevLesson"> · previous: <RouterLink :to="{ name: 'lesson', params: { id: prevLesson.id } }">{{ prevLesson.title }}</RouterLink></template>
          </p>
        </div>
      </div>
    </div>

    <div class="controls" role="toolbar" aria-label="Playback">
      <button type="button" class="btn btn-ghost btn-icon hide-sm" title="Restart (Home)" aria-label="Restart" @click="reset">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>
      </button>
      <button type="button" class="btn btn-icon" :disabled="index === 0" title="Back (←)" aria-label="Previous step" @click="stop(); prev()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6" /></svg>
      </button>
      <button type="button" class="btn btn-icon" :title="playing ? 'Pause (Space)' : 'Play (Space)'" :aria-label="playing ? 'Pause' : 'Play'" @click="togglePlay">
        <svg v-if="!playing" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10-6.5a1 1 0 0 0 0-1.72l-10-6.5A1 1 0 0 0 8 5.5z" /></svg>
        <svg v-else viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
      </button>
      <div class="scrub">
        <label class="sr-only" for="scrub">Step</label>
        <input id="scrub" type="range" min="1" :max="lesson.steps.length" :value="index + 1" @input="stop(); go(Number(($event.target as HTMLInputElement).value) - 1)" />
        <span class="pos">{{ index + 1 }} / {{ lesson.steps.length }}</span>
      </div>
      <label class="sr-only" for="speed">Speed</label>
      <select id="speed" v-model.number="speed" class="speed" @change="schedule">
        <option :value="0.5">0.5×</option>
        <option :value="1">1×</option>
        <option :value="2">2×</option>
      </select>
      <button v-if="!isLast" type="button" class="btn btn-primary" title="Next (→)" @click="stop(); next()">
        Next
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6" /></svg>
      </button>
      <RouterLink v-else-if="nextLesson" class="btn btn-primary" :to="{ name: 'lesson', params: { id: nextLesson.id } }">Next lesson</RouterLink>
      <RouterLink v-else class="btn btn-primary" to="/">Done</RouterLink>
    </div>
    </template>
  </main>
</template>
