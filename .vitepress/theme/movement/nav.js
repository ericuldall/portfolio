// Shared with the site nav (Title.vue, on every page), so this module stays tiny and imports nothing of the scene.
import { ref } from 'vue'

// Whether the homepage tour is at its arrival (#top). HomeMovement keeps it current; the logo links to '/#top' while
// the tour is anywhere else, which the tour takes as a jump home, and to a plain '/' at the arrival, where VitePress
// has nothing to push.
export const tourAtTop = ref(true)
