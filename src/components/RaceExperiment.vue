<script setup lang="ts">
import { computed, ref } from 'vue'
import { canSchedule, raceReplay, raceThreads } from '../lessons/race'
import type { CounterMode, RaceThread } from '../lessons/race'
import { markDone } from '../progress'
import CodePanel from './CodePanel.vue'
import MemoryView from './MemoryView.vue'

const schedule = ref<RaceThread[]>([])
const replay = ref<{ mode: CounterMode; turn: number } | null>(null)
const mode = computed(() => replay.value?.mode ?? 'plain')
const turn = computed(() => replay.value?.turn ?? schedule.value.length)
const trace = computed(() => raceReplay(schedule.value, mode.value))
const step = computed(() => trace.value.steps[turn.value])
const visited = computed(() => new Set(trace.value.steps.slice(0, turn.value).map(item => item.line)))
const counterModes = [
  { mode: 'plain', label: 'Plain counter' },
  { mode: 'atomic', label: 'Atomic counter' },
  { mode: 'synchronized', label: 'Synchronized counter' },
] as const
const complete = computed(() => raceThreads.every(thread => !canSchedule(schedule.value, thread)))
const results = computed(() => complete.value
  ? counterModes.map(({ mode, label }) => ({
    label,
    output: raceReplay(schedule.value, mode).steps.at(-1)?.scene.output[0],
  }))
  : [])

function run(thread: RaceThread) {
  if (replay.value || !canSchedule(schedule.value, thread)) return
  schedule.value.push(thread)
  if (complete.value) markDone('race-condition')
}

function loadLostUpdate() {
  replay.value = null
  schedule.value = [...raceThreads, ...raceThreads, ...raceThreads]
}

function startReplay(mode: CounterMode) {
  if (schedule.value.length) replay.value = { mode, turn: 0 }
}

function move(delta: number) {
  if (replay.value) {
    replay.value.turn = Math.max(0, Math.min(schedule.value.length, replay.value.turn + delta))
    if (complete.value && replay.value.turn === schedule.value.length) markDone('race-condition')
  }
}

function reset() {
  replay.value = null
  schedule.value = []
}
</script>

<template>
  <div class="stage race-stage">
    <div class="stage-left">
      <section class="panel narration race-controls" aria-labelledby="race-schedule-title">
        <h2 id="race-schedule-title">Schedule the threads</h2>
        <p v-if="replay">Use Next turn to replay the same choices with the {{ mode }} counter.</p>
        <p v-else>Pick which thread runs next. Each turn of the plain counter reads, adds, or writes.</p>
        <div v-if="!replay" class="race-actions" role="group" aria-label="Choose the next thread">
          <button v-for="thread in raceThreads" :key="thread" type="button" class="btn btn-primary"
                  :disabled="!canSchedule(schedule, thread)" @click="run(thread)">Run {{ thread }}</button>
          <button type="button" class="btn" @click="loadLostUpdate">Load lost update example</button>
        </div>
        <div v-else class="race-actions" role="group" aria-label="Step through the saved schedule">
          <button type="button" class="btn" :disabled="turn === 0" @click="move(-1)">Previous turn</button>
          <button type="button" class="btn btn-primary" :disabled="turn === schedule.length" @click="move(1)">Next turn</button>
          <button type="button" class="btn" :disabled="turn === schedule.length" @click="move(schedule.length)">Finish replay</button>
          <button type="button" class="btn btn-ghost" @click="replay = null">Edit schedule</button>
        </div>

        <ol v-if="schedule.length" class="race-turns" aria-label="Recorded schedule">
          <li v-for="(thread, index) in schedule" :key="index" :aria-current="index + 1 === turn ? 'step' : undefined">
            {{ thread }}
          </li>
        </ol>
        <div v-if="results.length" aria-live="polite">
          <h3>Final output for this schedule</h3>
          <dl class="race-results">
            <div v-for="result in results" :key="result.label">
              <dt>{{ result.label }}</dt>
              <dd>{{ result.output }}</dd>
            </div>
          </dl>
        </div>
        <div class="race-actions" role="group" aria-label="Replay the recorded schedule">
          <button v-for="counter in counterModes" :key="counter.mode" type="button" class="btn"
                  :aria-pressed="replay?.mode === counter.mode" :disabled="!schedule.length"
                  @click="startReplay(counter.mode)">Replay {{ counter.label.toLowerCase() }}</button>
          <button type="button" class="btn btn-ghost" :disabled="!schedule.length" @click="reset">Reset schedule</button>
        </div>
      </section>

      <section class="panel narration o-narr" aria-live="polite" aria-atomic="true">
        <div class="narr-meta"><b>Turn {{ turn }}/{{ schedule.length }}</b><span>{{ mode }} counter</span></div>
        <h2>{{ step.title }}</h2>
        <p>{{ step.text }}</p>
      </section>
      <section class="panel console o-cons" aria-label="Console output">
        <div class="panel-head"><span>Console</span><span v-if="!step.scene.output.length">waiting for join()</span></div>
        <pre><span class="prompt">$ java Main.java</span><template v-for="(text, i) in step.scene.output" :key="i">
<span class="new">{{ text }}</span></template></pre>
      </section>
    </div>

    <div class="stage-right">
      <MemoryView class="o-mem" :scene="step.scene" />
      <CodePanel class="o-code" :code="trace.code" :line="step.line" :visited="visited" />
      <details class="panel about o-extra">
        <summary>How replay works</summary>
        <p>Replay keeps every T1 and T2 choice. A plain increment takes three turns. The atomic increment and the synchronized block each finish in one simulated turn, so later turns for that thread are skipped.</p>
        <p>The model treats reads as seeing the latest write. In real Java the scheduler may pause a thread holding a monitor. Other threads still have to wait for that monitor before entering the same block.</p>
        <p><a href="https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/atomic/AtomicInteger.html#incrementAndGet()" target="_blank" rel="noopener noreferrer">Java 25 AtomicInteger reference</a></p>
      </details>
    </div>
  </div>
</template>
