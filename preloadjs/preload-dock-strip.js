// Preload for the dock handle / top collapse bar.
// - Receives the current dock edge and shows the visible bar for "top"; other edges stay transparent.
// - Reports clicks so the main process can reveal and focus the main window. Hovering is
//   polled by the main process so it works on the native title bar and across XWayland.
const { ipcRenderer } = require('electron');

let currentEdge = 'left';

function applyEdge() {
  if (document.documentElement) {
    document.documentElement.dataset.edge = currentEdge;
  }
}

ipcRenderer.on('dock-strip-edge', (_event, edge) => {
  if (edge === 'top' || edge === 'left' || edge === 'right' || edge === 'bottom') {
    currentEdge = edge;
  }
  applyEdge();
});

window.addEventListener('DOMContentLoaded', () => {
  applyEdge();

  document.documentElement.addEventListener('click', () => {
    ipcRenderer.send('dock-strip-click');
  });
});
