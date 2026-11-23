<script setup lang="ts">
import type { Quiz } from '../lessons/engine'

const props = defineProps<{ quiz: Quiz; picked: number | undefined }>()
const emit = defineEmits<{ pick: [index: number] }>()
const letters = 'ABCD'

function state(index: number) {
  if (props.picked === undefined) return ''
  if (index === props.quiz.answer) return 'right'
  return index === props.picked ? 'wrong' : ''
}
</script>

<template>
  <div class="quiz" role="group" aria-label="Predict the next step">
    <div class="quiz-q"><span class="tag">Predict</span><span>{{ quiz.question }}</span></div>
    <div class="quiz-options">
      <button v-for="(option, index) in quiz.options" :key="index" type="button"
              :class="state(index)" :disabled="picked !== undefined"
              :aria-pressed="picked === index" @click="emit('pick', index)">
        <span class="k">{{ letters[index] }}</span>{{ option }}
      </button>
    </div>
    <p v-if="picked !== undefined" class="quiz-result" aria-live="polite">
      <b v-if="picked === quiz.answer" class="ok">Correct.</b>
      <b v-else class="no">Not quite.</b>
      {{ quiz.why }} Press <kbd>→</kbd> to see it happen.
    </p>
    <p v-else class="quiz-result">Pick an answer, or press <kbd>→</kbd> to skip ahead.</p>
  </div>
</template>
