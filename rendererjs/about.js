// Populate version info.
const appversion = document.getElementById('app-version');
window.electronAPI.onVersion((value) => {
  appversion.innerText = value;
})

