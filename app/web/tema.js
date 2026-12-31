// Aplica el tema antes de pintar, para evitar un destello.
try { document.documentElement.dataset.theme = localStorage.getItem('dtwaam-tema') || 'light'; } catch (e) { /* sin almacenamiento */ }
