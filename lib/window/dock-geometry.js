/**
 * Window docking geometry helpers.
 * Pure calculations with no Electron dependency, so they can be unit-tested with node --test.
 */

/** Edge priority for tie-breaking: left/right before top/bottom, left before right. */
const EDGE_ORDER = ['left', 'right', 'top', 'bottom'];

/**
 * Calculate the distance from the window to each work-area edge and return the nearest edge.
 * @param {{x:number,y:number,width:number,height:number}} windowRect
 * @param {{x:number,y:number,width:number,height:number}} workArea
 * @returns {{edge:'left'|'right'|'top'|'bottom', distance:number}}
 */
function chooseNearestEdge(windowRect, workArea) {
  const distances = {
    left: windowRect.x - workArea.x,
    right: workArea.x + workArea.width - (windowRect.x + windowRect.width),
    top: windowRect.y - workArea.y,
    bottom: workArea.y + workArea.height - (windowRect.y + windowRect.height),
  };
  let nearestEdge = EDGE_ORDER[0];
  for (const edge of EDGE_ORDER) {
    if (distances[edge] < distances[nearestEdge]) nearestEdge = edge;
  }
  return { edge: nearestEdge, distance: distances[nearestEdge] };
}

/**
 * Clamp the along-edge position to [start, start + totalLength - objectLength],
 * so the docked window or handle never exceeds the work area.
 */
function clampAlongEdge(start, totalLength, objectLength, desiredPosition) {
  const maxPosition = start + totalLength - objectLength;
  if (maxPosition < start) return start; // Object is longer than the work area.
  return Math.min(Math.max(desiredPosition, start), maxPosition);
}

/**
 * Compute the full rectangle for the main window docked to the given edge.
 * Along-edge offset means y for left/right edges and x for top/bottom edges.
 */
function computeDockRect(edge, workArea, windowSize, alongEdgeOffset) {
  const width = windowSize.width;
  const height = windowSize.height;

  if (edge === 'left') {
    return {
      x: workArea.x,
      y: clampAlongEdge(workArea.y, workArea.height, height, alongEdgeOffset),
      width,
      height,
    };
  }
  if (edge === 'right') {
    return {
      x: workArea.x + workArea.width - width,
      y: clampAlongEdge(workArea.y, workArea.height, height, alongEdgeOffset),
      width,
      height,
    };
  }
  if (edge === 'top') {
    return {
      x: clampAlongEdge(workArea.x, workArea.width, width, alongEdgeOffset),
      y: workArea.y,
      width,
      height,
    };
  }
  return {
    x: clampAlongEdge(workArea.x, workArea.width, width, alongEdgeOffset),
    y: workArea.y + workArea.height - height,
    width,
    height,
  };
}

/**
 * Compute the handle window rectangle. The handle runs along the same edge as the
 * main window, has a fixed thickness, and stays fully inside the work area.
 */
function computeHandleRect(edge, workArea, windowSize, alongEdgeOffset, thickness = 6) {
  if (edge === 'left' || edge === 'right') {
    const length = Math.min(windowSize.height, workArea.height);
    return {
      x: edge === 'left' ? workArea.x : workArea.x + workArea.width - thickness,
      y: clampAlongEdge(workArea.y, workArea.height, length, alongEdgeOffset),
      width: thickness,
      height: length,
    };
  }

  const length = Math.min(windowSize.width, workArea.width);
  return {
    x: clampAlongEdge(workArea.x, workArea.width, length, alongEdgeOffset),
    y: edge === 'top' ? workArea.y : workArea.y + workArea.height - thickness,
    width: length,
    height: thickness,
  };
}

/**
 * Compute the edge hover band: covers the whole work-area edge and extends inward
 * by the given thickness, so hovering anywhere near that edge can reveal the window.
 */
function computeEdgeHoverBand(edge, workArea, thickness = 16) {
  if (edge === 'left') {
    return { x: workArea.x, y: workArea.y, width: thickness, height: workArea.height };
  }
  if (edge === 'right') {
    return {
      x: workArea.x + workArea.width - thickness,
      y: workArea.y,
      width: thickness,
      height: workArea.height,
    };
  }
  if (edge === 'top') {
    return { x: workArea.x, y: workArea.y, width: workArea.width, height: thickness };
  }
  return {
    x: workArea.x,
    y: workArea.y + workArea.height - thickness,
    width: workArea.width,
    height: thickness,
  };
}

/** Check whether a point is inside a rectangle (boundaries included, optional tolerance). */
function pointInRect(point, rect, tolerance = 0) {
  return (
    point.x >= rect.x - tolerance &&
    point.x <= rect.x + rect.width + tolerance &&
    point.y >= rect.y - tolerance &&
    point.y <= rect.y + rect.height + tolerance
  );
}

module.exports = {
  chooseNearestEdge,
  computeDockRect,
  computeHandleRect,
  computeEdgeHoverBand,
  clampAlongEdge,
  pointInRect,
};
