<script setup lang="ts">
import { computed } from 'vue'
import { lessons, tracks, minutes, lessonById } from '../lessons'
import { completed, lastVisited } from '../progress'

const totalSteps = lessons.reduce((sum, lesson) => sum + lesson.steps.length, 0)
const totalQuizzes = lessons.reduce((sum, lesson) => sum + lesson.steps.filter(step => step.quiz).length, 0)
const byTrack = computed(() => tracks.map(track => ({ ...track, lessons: lessons.filter(lesson => lesson.track === track.name) })))
const resume = computed(() => {
  const last = lastVisited.value
  if (!last) return null
  const lesson = lessonById(last.id)
  return lesson && !completed.value.includes(lesson.id) ? { lesson, step: last.step, view: last.view } : null
})
// Track names contain spaces and "&"; aria-labelledby needs a single, space-free id.
const trackId = (name: string) => 't-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
const doneCount = computed(() => completed.value.filter(id => lessonById(id)).length)
</script>

<template>
  <main class="wrap">
    <section class="hero">
      <div class="eyebrow"><i></i>Interactive · Java 25 LTS</div>
      <h1>See what the JVM does, <span class="grad">one line at a time.</span></h1>
      <p class="lead">Step through short Java programs and watch the stack, the heap and every reference change as each line runs. Predict what happens next, then see if you were right.</p>
      <div class="hero-cta">
        <RouterLink v-if="resume" class="btn btn-primary"
                    :to="{ name: 'lesson', params: { id: resume.lesson.id }, query: resume.view === 'experiment' ? {} : { step: resume.step } }">
          Continue: {{ resume.lesson.title }}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </RouterLink>
        <RouterLink :class="['btn', resume ? '' : 'btn-primary']" :to="{ name: 'lesson', params: { id: lessons[0].id } }">
          Start with {{ lessons[0].title }}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </RouterLink>
        <a class="btn btn-ghost" href="#tracks">Browse all lessons</a>
      </div>
      <div class="stats">
        <div class="stat"><b>{{ lessons.length }}</b><span>lessons</span></div>
        <div class="stat"><b>{{ totalSteps }}</b><span>animated steps</span></div>
        <div class="stat"><b>{{ totalQuizzes }}</b><span>predict-the-output quizzes</span></div>
        <div class="stat"><b>{{ doneCount }}/{{ lessons.length }}</b><span>completed by you</span></div>
      </div>
    </section>

    <div id="tracks">
      <section v-for="track in byTrack" :key="track.name" class="track" :aria-labelledby="trackId(track.name)">
        <div class="track-head">
          <h2 :id="trackId(track.name)">{{ track.name }}</h2>
          <p>{{ track.blurb }}</p>
          <span class="count">{{ track.lessons.length }} {{ track.lessons.length === 1 ? 'lesson' : 'lessons' }}</span>
        </div>
        <div class="cards">
          <RouterLink v-for="lesson in track.lessons" :key="lesson.id" class="lesson-card" :to="{ name: 'lesson', params: { id: lesson.id } }">
            <span v-if="completed.includes(lesson.id)" class="done-mark" title="Completed">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7" /></svg>
              <span class="sr-only">Completed</span>
            </span>
            <div class="lc-top">
              <span class="glyph" aria-hidden="true">{{ lesson.glyph }}</span>
              <h3>{{ lesson.title }}</h3>
            </div>
            <p>{{ lesson.summary }}</p>
            <div class="lc-meta">
              <span class="pill" :class="lesson.level">{{ lesson.level }}</span>
              <span>{{ lesson.steps.length }} steps</span>
              <span>·</span>
              <span>~{{ minutes(lesson) }} min</span>
            </div>
          </RouterLink>
        </div>
      </section>
    </div>
  </main>
</template>
