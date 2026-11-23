<script setup lang="ts">
import { theme, toggleTheme } from './progress'
</script>

<template>
  <header class="top">
    <div class="wrap top-inner">
      <RouterLink to="/" class="brand" aria-label="Java, visually home">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z" /><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16M9 3v2M12 3v2" /></svg>
        </span>
        Java, visually
      </RouterLink>
      <span class="badge"><b>Java 25</b> LTS</span>
      <nav class="top-nav" aria-label="Main">
        <RouterLink to="/">Lessons</RouterLink>
        <button type="button" class="icon-btn" :aria-label="theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'" @click="toggleTheme">
          <svg v-if="theme === 'dark'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
          <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></svg>
        </button>
      </nav>
    </div>
  </header>
  <RouterView />
  <footer class="wrap footer">
    <span>Java, visually · models simplified for teaching, semantics checked against Java SE 25.</span>
    <span>Made by <a href="https://baniamin.com" target="_blank" rel="noopener">Baniamin Shams</a></span>
  </footer>
</template>
