/**
 * Top collapse-bar controller.
 *
 * The main window is normally visible. When collapsed via the tray menu or the close
 * button, it is hidden and a 30px bar stays at the top of the work area. Hovering the
 * bar expands the window again; with persistent collapse enabled, moving the pointer
 * away from the window collapses it.
 *
 * Platform notes (GNOME/Wayland with Electron on XWayland):
 * - Hiding a window before its first map can be ignored by the compositor: the native
 *   window stays visible while Electron reports isVisible() === false. The window is
 *   therefore created hidden when the app starts collapsed, and is never hidden before
 *   it has actually been shown.
 * - Window managers keep decorated windows below the top edge (about 37px here). The
 *   actual bounds returned by getBounds() are treated as the truth; trying to
 *   compensate for the offset creates a feedback loop because the position is clamped.
 * - Pointer tracking is polled in the main process. DOM pointer events are unreliable
 *   for the native title bar, and the bar window can receive a synthetic enter when it
 *   appears under a stationary pointer.
 */
const path = require('node:path');
const { app, BrowserWindow, ipcMain, screen } = require('electron');
const { computeDockRect, computeHandleRect, pointInRect } = require('./dock-geometry.js');

const POLL_INTERVAL = 80;
const HIDE_DELAY = 350;
const HANDLE_THICKNESS = 6;
// Height of the top collapse bar, similar to a collapsed title bar.
const TOP_BAR_HEIGHT = 30;
// Consecutive outside polls before scheduling a collapse.
const OUTSIDE_SAMPLES = 4;
// Ignore outside samples briefly after expanding while the window manager maps the window.
const EXPAND_GRACE_MS = 300;
// Extra height below the bar that still belongs to the dock area, so the gap left by
// window decorations and the native title bar never counts as leaving the window.
const DOCK_ZONE_EXTRA = 8;
// Upper bound for the decoration gap included in the dock zone (setBounds clamps the
// window near the top edge, but the window can also have been moved down).
const MAX_DOCK_GAP = 70;
const EDGE = 'top';
const HANDLE_PAGE_PATH = path.join(__dirname, '..', '..', 'html', 'dock-strip.html');
const HANDLE_PRELOAD_PATH = path.join(__dirname, '..', '..', 'preloadjs', 'preload-dock-strip.js');

/**
 * Check whether the current backend supports programmatic window positioning.
 * Native Wayland does not allow applications to position top-level windows.
 */
function checkPositioningSupport() {
  if (process.platform !== 'linux') return { ok: true };

  const platform = app.commandLine.getSwitchValue('ozone-platform');
  const hint = process.env.ELECTRON_OZONE_PLATFORM_HINT || '';
  if (platform === 'wayland' || hint === 'wayland' || hint === 'auto') {
    return {
      ok: false,
      reason:
        'Running with the native Wayland backend; Electron cannot control window position. ' +
        'Remove ELECTRON_OZONE_PLATFORM_HINT or start with --ozone-platform=x11.',
    };
  }
  return { ok: true };
}

/**
 * Create the top collapse-bar controller.
 * @param {object} options
 * @param {import('electron').BrowserWindow} options.mainWindow
 */
function createEdgeDock({ mainWindow }) {
  let enabled = false;
  let state = 'off'; // off | shown | hidden
  let collapsed = false;
  let autoCollapse = false;
  let autoCollapseTimer = null;
  let pollTimer = null;

  let handleWindow = null;
  let handleRect = null;
  // The bar must be left once after it appears before a hover can expand the window.
  // This prevents a collapse/reveal loop when the bar appears under a stationary pointer.
  let handleArmed = false;

  let pointerWasInside = false;
  let outsideSamples = 0;
  let expandGraceUntil = 0;

  // Last bounds observed while the window was visible. getBounds() while hidden may
  // report the requested (pre-window-manager) position, so keep the visible truth.
  let visibleBounds = null;
  // Height of the native decoration above getBounds(). Under XWayland the window
  // manager reports only the client area, so the title bar is outside getBounds().
  // It is measured after each reveal and used for pointer hit-testing.
  let titlebarInset = 0;
  let measureInsetUntil = 0;

  function getReferenceBounds() {
    if (mainWindow.isVisible()) return mainWindow.getBounds();
    return visibleBounds || mainWindow.getBounds();
  }

  function getWorkArea(bounds) {
    return screen.getDisplayMatching(bounds).workArea;
  }

  function getDockTarget(bounds) {
    const workArea = getWorkArea(bounds);
    return computeDockRect(EDGE, workArea, bounds, bounds.x);
  }

  function getBarRect(bounds, workArea) {
    return computeHandleRect(EDGE, workArea, bounds, bounds.x, TOP_BAR_HEIGHT);
  }

  /**
   * The bar, the decoration gap below it and the native title bar form the dock area.
   * The pointer staying there must not count as leaving the window.
   */
  function getDockZone(bounds, workArea) {
    const bar = getBarRect(bounds, workArea);
    const gap = Math.min(Math.max(0, bounds.y - workArea.y), MAX_DOCK_GAP);
    return {
      x: bar.x,
      y: bar.y,
      width: bar.width,
      height: Math.max(bar.height, gap + DOCK_ZONE_EXTRA),
    };
  }

  function ensureHandleWindow() {
    if (handleWindow && !handleWindow.isDestroyed()) return handleWindow;

    handleWindow = new BrowserWindow({
      width: HANDLE_THICKNESS,
      height: 320,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      focusable: false,
      webPreferences: {
        preload: HANDLE_PRELOAD_PATH,
        sandbox: true,
      },
    });
    handleWindow.loadFile(HANDLE_PAGE_PATH);
    handleWindow.webContents.on('did-finish-load', sendEdgeToHandle);
    handleWindow.on('closed', () => {
      handleWindow = null;
    });

    return handleWindow;
  }

  function sendEdgeToHandle() {
    if (handleWindow && !handleWindow.isDestroyed()) {
      handleWindow.webContents.send('dock-strip-edge', EDGE);
    }
  }

  function showHandle() {
    const bounds = getReferenceBounds();
    const workArea = getWorkArea(bounds);
    handleRect = getBarRect(bounds, workArea);

    const handle = ensureHandleWindow();
    handle.setBounds(handleRect);
    sendEdgeToHandle();
    handle.showInactive();
    // Reassert always-on-top and raise the bar so later windows do not cover it.
    handle.setAlwaysOnTop(true);
    try {
      handle.moveTop();
    } catch (error) {
      console.warn('[edge-dock] Failed to raise collapse bar:', error.message);
    }

    // If the bar appeared under the pointer, wait until the pointer leaves before
    // treating it as a hover. Otherwise a collapse triggered by a pointer at the top
    // immediately expands again and the window visibly flickers.
    handleArmed = false;
  }

  function hideHandle() {
    if (handleWindow && !handleWindow.isDestroyed() && handleWindow.isVisible()) {
      handleWindow.hide();
    }
    handleRect = null;
    handleArmed = false;
  }

  function reveal(focus = false) {
    if (!enabled) return;
    if (process.env.WODICT_DOCK_DEBUG === '1') console.log('[edge-dock] Reveal', focus ? '(focus)' : '(hover)');

    cancelAutoCollapse();
    const reference = getReferenceBounds();
    const target = getDockTarget(reference);

    collapsed = false;
    state = 'shown';
    // Auto-collapse is armed by observing the pointer inside the window (or its dock
    // area); it cannot trigger while the pointer is still on the bar.
    pointerWasInside = false;
    outsideSamples = 0;
    expandGraceUntil = Date.now() + EXPAND_GRACE_MS;
    measureInsetUntil = Date.now() + 600;
    visibleBounds = { ...target };

    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.setBounds(target);
    mainWindow.setSkipTaskbar(false);
    mainWindow.setAlwaysOnTop(true);
    if (focus) {
      mainWindow.show();
    } else {
      mainWindow.showInactive();
    }
    mainWindow.setAlwaysOnTop(true);

    if (!mainWindow.isVisible()) {
      // Do not leave the app with neither the window nor the bar.
      showHandle();
      return;
    }
    hideHandle();
  }

  /**
   * Persistent collapse-to-top: dock the window to the top of the work area and
   * switch to the collapse bar.
   */
  function collapseToTop() {
    if (process.env.WODICT_DOCK_DEBUG === '1') console.log('[edge-dock] Collapse to top');
    cancelAutoCollapse();
    pointerWasInside = false;
    outsideSamples = 0;
    expandGraceUntil = 0;

    if (!enabled) {
      mainWindow.hide();
      return;
    }

    const wasVisible = mainWindow.isVisible();
    const bounds = wasVisible ? mainWindow.getBounds() : getReferenceBounds();
    visibleBounds = { ...bounds };

    collapsed = true;
    if (wasVisible) {
      // The hide handler flips the state and shows the bar.
      state = 'shown';
      mainWindow.hide();
      return;
    }

    state = 'hidden';
    showHandle();
  }

  function cancelAutoCollapse() {
    if (autoCollapseTimer) {
      clearTimeout(autoCollapseTimer);
      autoCollapseTimer = null;
    }
  }

  function scheduleAutoCollapse() {
    if (autoCollapseTimer) return;
    if (process.env.WODICT_DOCK_DEBUG === '1') console.log('[edge-dock] Auto-collapse scheduled');
    autoCollapseTimer = setTimeout(() => {
      autoCollapseTimer = null;
      if (!enabled || !autoCollapse || state !== 'shown') return;
      if (mainWindow.isMinimized()) return;
      collapseToTop();
    }, HIDE_DELAY);
  }

  function handleWindowShow() {
    if (!enabled) return;
    state = 'shown';
    collapsed = false;
    cancelAutoCollapse();
    outsideSamples = 0;
    hideHandle();
    if (mainWindow.isVisible()) visibleBounds = mainWindow.getBounds();
    mainWindow.setAlwaysOnTop(true);
  }

  function handleWindowHide() {
    if (!enabled) return;
    if (process.env.WODICT_DOCK_DEBUG === '1') console.log('[edge-dock] Window hidden');
    state = 'hidden';
    cancelAutoCollapse();
    pointerWasInside = false;
    outsideSamples = 0;
    expandGraceUntil = 0;
    if (collapsed) {
      showHandle();
    } else {
      hideHandle();
    }
  }

  function handleWindowMove() {
    // Dragging is an intentional interaction; never collapse mid-drag.
    cancelAutoCollapse();
    outsideSamples = 0;
    if (mainWindow.isVisible()) visibleBounds = mainWindow.getBounds();
  }

  function handleWindowResize() {
    cancelAutoCollapse();
    outsideSamples = 0;
    if (mainWindow.isVisible()) visibleBounds = mainWindow.getBounds();
  }

  function handleWindowBlur() {
    if (!enabled) return;
    // Reassert topmost when switching to another app; don't steal topmost from
    // in-app config/about/selection windows.
    if (!hasOtherVisibleAppWindow()) mainWindow.setAlwaysOnTop(true);
    // Do not collapse on blur: focus changes happen while the pointer is on the native
    // title bar (and when the window is shown inactive), which caused a hide/reveal loop.
  }

  function handleWindowFocus() {
    if (!enabled) return;
    cancelAutoCollapse();
    mainWindow.setAlwaysOnTop(true);
  }

  function updateCollapsed() {
    if (!collapsed || !handleRect) return;
    const cursor = screen.getCursorScreenPoint();
    if (!pointInRect(cursor, handleRect)) {
      handleArmed = true;
      return;
    }
    if (handleArmed) reveal(false);
  }

  function poll() {
    if (!enabled) return;

    if (state === 'hidden') {
      updateCollapsed();
      return;
    }
    if (state !== 'shown') return;
    if (mainWindow.isMinimized()) return;
    if (!mainWindow.isVisible()) {
      handleWindowHide();
      return;
    }

    const bounds = mainWindow.getBounds();
    visibleBounds = bounds;

    const workArea = getWorkArea(bounds);
    if (Date.now() < measureInsetUntil) {
      // When docked, the window manager keeps the client below its decoration; the
      // distance is the title bar height, which is outside getBounds().
      titlebarInset = Math.max(0, Math.min(bounds.y - workArea.y, 100));
    }
    if (!autoCollapse) return;

    const cursor = screen.getCursorScreenPoint();
    const insideWindow = pointInRect(cursor, {
      x: bounds.x,
      y: bounds.y - titlebarInset,
      width: bounds.width,
      height: bounds.height + titlebarInset,
    }, 2);
    const inDockZone = pointInRect(cursor, getDockZone(bounds, workArea));
    if (insideWindow || inDockZone) {
      pointerWasInside = true;
      outsideSamples = 0;
      cancelAutoCollapse();
      return;
    }
    if (Date.now() < expandGraceUntil) {
      outsideSamples = 0;
      return;
    }
    if (!pointerWasInside) {
      outsideSamples = 0;
      return;
    }

    outsideSamples += 1;
    if (outsideSamples >= OUTSIDE_SAMPLES) scheduleAutoCollapse();
  }

  function startPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(poll, POLL_INTERVAL);
  }

  function hasOtherVisibleAppWindow() {
    return BrowserWindow.getAllWindows().some(
      (window) => window !== mainWindow && window !== handleWindow
        && !window.isDestroyed() && window.isVisible(),
    );
  }

  function handleHandleClick() {
    if (!enabled) return;
    if (state === 'hidden') {
      reveal(true);
      return;
    }
    if (mainWindow.isVisible()) mainWindow.focus();
  }

  function setAutoCollapse(enable) {
    autoCollapse = !!enable;
    pointerWasInside = false;
    outsideSamples = 0;
    expandGraceUntil = 0;
    cancelAutoCollapse();
  }

  function setEnabled(enable) {
    if (!enable) {
      if (!enabled) return { ok: true };

      enabled = false;
      state = 'off';
      collapsed = false;
      cancelAutoCollapse();
      pointerWasInside = false;
      outsideSamples = 0;
      expandGraceUntil = 0;
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      hideHandle();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.setSkipTaskbar(false);
      mainWindow.setAlwaysOnTop(true);
      return { ok: true };
    }

    const support = checkPositioningSupport();
    if (!support.ok) return support;
    if (enabled) return { ok: true };

    enabled = true;
    collapsed = false;
    state = mainWindow.isVisible() ? 'shown' : 'hidden';
    cancelAutoCollapse();
    pointerWasInside = false;
    outsideSamples = 0;
    expandGraceUntil = 0;
    visibleBounds = mainWindow.getBounds();
    hideHandle();
    startPolling();
    if (mainWindow.isVisible()) mainWindow.setAlwaysOnTop(true);
    return { ok: true };
  }

  function show(focus = true) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (!enabled) {
      if (!mainWindow.isVisible()) {
        if (focus) {
          mainWindow.show();
        } else {
          mainWindow.showInactive();
        }
      } else if (focus) {
        mainWindow.focus();
      }
      mainWindow.setSkipTaskbar(false);
      mainWindow.setAlwaysOnTop(true);
      return;
    }

    if (collapsed) {
      reveal(focus);
      return;
    }

    cancelAutoCollapse();
    state = 'shown';
    collapsed = false;
    hideHandle();
    mainWindow.setSkipTaskbar(false);
    mainWindow.setAlwaysOnTop(true);
    if (!mainWindow.isVisible()) {
      if (focus) {
        mainWindow.show();
      } else {
        mainWindow.showInactive();
      }
    } else if (focus) {
      mainWindow.focus();
    }
    mainWindow.setAlwaysOnTop(true);
  }

  function dispose() {
    enabled = false;
    state = 'off';
    collapsed = false;
    autoCollapse = false;
    cancelAutoCollapse();
    pointerWasInside = false;
    outsideSamples = 0;
    expandGraceUntil = 0;

    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }

    mainWindow.removeListener('show', handleWindowShow);
    mainWindow.removeListener('hide', handleWindowHide);
    mainWindow.removeListener('move', handleWindowMove);
    mainWindow.removeListener('resize', handleWindowResize);
    mainWindow.removeListener('blur', handleWindowBlur);
    mainWindow.removeListener('focus', handleWindowFocus);
    screen.removeListener('display-metrics-changed', handleDisplayChange);
    screen.removeListener('display-removed', handleDisplayChange);
    screen.removeListener('display-added', handleDisplayChange);
    ipcMain.removeListener('dock-strip-click', handleHandleClick);

    if (handleWindow && !handleWindow.isDestroyed()) handleWindow.destroy();
    handleWindow = null;
    handleRect = null;
    handleArmed = false;
  }

  function handleDisplayChange() {
    if (!enabled) return;
    if (collapsed) {
      showHandle(); // Recompute the bar position for the current work area.
    }
  }

  mainWindow.on('show', handleWindowShow);
  mainWindow.on('hide', handleWindowHide);
  mainWindow.on('move', handleWindowMove);
  mainWindow.on('resize', handleWindowResize);
  mainWindow.on('blur', handleWindowBlur);
  mainWindow.on('focus', handleWindowFocus);
  screen.on('display-metrics-changed', handleDisplayChange);
  screen.on('display-removed', handleDisplayChange);
  screen.on('display-added', handleDisplayChange);
  ipcMain.on('dock-strip-click', handleHandleClick);

  return { setEnabled, setAutoCollapse, show, collapseToTop, dispose };
}

module.exports = { createEdgeDock, checkPositioningSupport };
