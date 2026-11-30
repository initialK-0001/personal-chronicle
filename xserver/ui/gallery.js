for (const section of document.querySelectorAll('.overlay-comparison')) {
    const frame = section.querySelector('.overlay-frame');
    const slider = section.querySelector('input[type=range]');
    const paint = () => frame.style.setProperty('--split', slider.value + '%');
    function move(event) {
        const box = frame.getBoundingClientRect();
        slider.value = String(Math.round((event.clientX - box.left) * 100 / box.width));
        paint();
    }
    frame.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        frame.setPointerCapture(event.pointerId);
        move(event);
    });
    frame.addEventListener('pointermove', event => {
        if (frame.hasPointerCapture(event.pointerId)) move(event);
    });
    frame.addEventListener('dragstart', event => event.preventDefault());
    slider.addEventListener('input', paint);
    section.hidden = false;
}
