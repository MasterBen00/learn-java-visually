<script setup lang="ts">
import { computed, ref } from 'vue'
import { lessons } from './lessons'

const lessonIndex = ref(0)
const stepIndex = ref(0)
const lesson = computed(() => lessons[lessonIndex.value])
const step = computed(() => lesson.value.steps[stepIndex.value])
const codeTokens = /("(?:[^"\\]|\\.)*"|\b(?:public|static|void|int|var|new|null|return)\b|\b\d+\b|\/\/.*$)/g
function selectLesson(index: number) {
  lessonIndex.value = index
  stepIndex.value = 0
}
function tokenClass(token: string) {
  if (token.startsWith('//')) return 'comment'
  if (token.startsWith('"')) return 'string'
  if (/^\d/.test(token)) return 'number'
  return 'keyword'
}
</script>

<template>
  <header class="masthead"><div class="wrap mast-inner">
    <a href="/" class="brand"><img src="/icon.svg" alt="" width="33" height="33"> Java, visually</a>
    <span>JDK 21</span>
  </div></header>
  <main class="wrap">
    <h1>Learn Java visually</h1>
    <nav class="lessons" aria-label="Lessons">
      <button v-for="(item, index) in lessons" :key="item.name" type="button" :aria-pressed="index === lessonIndex" @click="selectLesson(index)">
        <strong>{{ item.name }}</strong><span>{{ item.subtitle }}</span>
      </button>
    </nav>
    <div class="lesson-head">
      <h2>{{ lesson.name }}</h2>
      <div class="controls">
        <button type="button" @click="stepIndex = 0">Reset</button>
        <button type="button" :disabled="stepIndex === 0" @click="stepIndex--">Back</button>
        <button type="button" class="primary" :disabled="stepIndex + 1 === lesson.steps.length" @click="stepIndex++">Next step</button>
      </div>
    </div>
    <div class="workspace">
      <section class="editor" aria-labelledby="code-title">
        <h3 id="code-title">Java snippet</h3>
        <ol class="code">
          <li v-for="(line, index) in lesson.code" :key="index" :class="{ active: step.line === index + 1 }" :aria-current="step.line === index + 1 ? 'step' : undefined">
            <span class="line-num" aria-hidden="true">{{ index + 1 }}</span>
            <code><span v-for="(token, part) in line.split(codeTokens)" :key="part" :class="part % 2 ? tokenClass(token) : ''">{{ token }}</span></code>
          </li>
        </ol>
      </section>
      <section class="state" aria-labelledby="state-title">
        <div class="state-head"><h3 id="state-title">Runtime model</h3><span><i aria-hidden="true"></i> Changed this step</span></div>
        <div class="groups" :class="{ memory: lessonIndex === 0 }">
          <section v-for="group in step.groups" :key="group.title" class="group" :class="group.area">
            <h4>{{ group.title }}</h4>
            <ul><li v-for="(item, index) in group.items" :key="item" :class="{ changed: group.changed === index }">
              {{ item }}<span v-if="group.changed === index" class="sr-only"> (changed)</span>
            </li></ul>
          </section>
        </div>
      </section>
    </div>
    <section class="explain" aria-live="polite" aria-atomic="true">
      <p class="count">Step {{ stepIndex + 1 }} of {{ lesson.steps.length }} · Line {{ step.line }}</p>
      <h3>{{ step.title }}</h3>
      <p>{{ step.explanation }}</p>
    </section>
    <details>
      <summary>JDK behavior and simplifications</summary>
      <p>{{ lesson.scope }} <a :href="lesson.source" target="_blank" rel="noopener noreferrer">JDK reference</a></p>
    </details>
  </main>
</template>
