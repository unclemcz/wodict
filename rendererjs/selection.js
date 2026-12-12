let startX, startY, endX, endY;
let isSelecting = false;

// DOM elements.
const overlay = document.getElementById('selectionOverlay');
const rect = document.getElementById('selectionRect');

if (!overlay || !rect) {
    console.error('Missing #selectionOverlay or #selectionRect; check the HTML structure.');
    throw new Error('Missing required DOM elements.');
}

function updateSelection() {
    if (!isSelecting) return;

    rect.style.left = `${Math.min(startX, endX)}px`;
    rect.style.top = `${Math.min(startY, endY)}px`;
    rect.style.width = `${Math.abs(endX - startX)}px`;
    rect.style.height = `${Math.abs(endY - startY)}px`;
    rect.style.display = 'block';
}

function onMouseMove(e) {
    endX = e.clientX;
    endY = e.clientY;
    updateSelection();
}

function onMouseUp(e) {
    isSelecting = false;

    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mouseup', onMouseUp);

    const width = Math.abs(endX - startX);
    const height = Math.abs(endY - startY);

    // Get the window position on screen.
    const windowPosition = {
        x: window.screenX, // Window top-left X in screen coordinates.
        y: window.screenY  // Window top-left Y in screen coordinates.
    };
    // Calculate screen coordinates.
    const screenX = windowPosition.x + Math.min(startX, endX);
    const screenY = windowPosition.y + Math.min(startY, endY);

    // Send the result to the main process through the preload script.
    window.api.send('selection-complete', {
        x: screenX,
        y: screenY,
        width,
        height,
    });

    // Close the window.
    setTimeout(() => {
        window.close();
    }, 100);
}


// Handle Escape to cancel screen selection.
function onKeyUp(e) {
    console.log('Key released:', e.key); // Log every key.
    if (e.key === 'Escape' || e.key === 'Esc') { // Handle browser differences.
        isSelecting = false;

        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        window.removeEventListener('keyup', onKeyUp); // Remove this listener.

        // Close the window.
        setTimeout(() => {
            window.close();
        }, 100);
    }
}


document.addEventListener('DOMContentLoaded', () => {
    window.addEventListener('keyup', onKeyUp);
    console.log('Escape listener bound on window load');
});



overlay.addEventListener('mousedown', (e) => {
    e.preventDefault();

    isSelecting = true;
    startX = e.clientX;
    startY = e.clientY;
    endX = startX;
    endY = startY;

    rect.style.display = 'block';
    updateSelection();

    // Bind to window so events are not lost when dragging outside.
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    //window.addEventListener('keyup', onKeyUp);
    //console.log('Escape listener bound'); // Confirm execution reaches here.
});