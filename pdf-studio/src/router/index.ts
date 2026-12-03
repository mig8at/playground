import { createRouter, createWebHistory } from 'vue-router'
import HomePage from '../pages/HomePage.vue'
import ProjectPage from '../pages/ProjectPage.vue'

// Las listas van en el arranque; el asistente y la vista de un documento se cargan al abrirlos.
// Proyectos → documentos de un proyecto → un documento (sólo lectura) o el asistente para crear uno.
const routes = [
    { path: '/', component: HomePage },
    { path: '/project/:projectId', component: ProjectPage, props: true },
    { path: '/catalog', component: () => import('../pages/CatalogPage.vue') },
    { path: '/project/:projectId/new', component: () => import('../pages/AssistantPage.vue'), props: true },
    { path: '/project/:projectId/doc/:docId', component: () => import('../pages/DocumentPage.vue'), props: true },
]

export const router = createRouter({
    history: createWebHistory(),
    routes,
})
