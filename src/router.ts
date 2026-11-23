import { createRouter, createWebHistory } from 'vue-router'
import HomeView from './views/HomeView.vue'
import { lessonById } from './lessons'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'home', component: HomeView, meta: { title: 'Java, visually · Learn how Java really runs' } },
    {
      path: '/lesson/:id',
      name: 'lesson',
      component: () => import('./views/LessonView.vue'),
      props: true,
      beforeEnter: to => (lessonById(String(to.params.id)) ? true : { name: 'not-found', params: { path: ['lesson', String(to.params.id)] } }),
    },
    { path: '/:path(.*)*', name: 'not-found', component: () => import('./views/NotFound.vue'), meta: { title: 'Not found · Java, visually' } },
  ],
  scrollBehavior(to, from, saved) {
    if (saved) return saved
    if (to.hash) return { el: to.hash, top: 80 }
    if (to.path === from.path) return false
    return { top: 0 }
  },
})

router.afterEach(to => {
  if (typeof to.meta.title === 'string') document.title = to.meta.title
})
