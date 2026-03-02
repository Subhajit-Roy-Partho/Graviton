document.addEventListener('DOMContentLoaded', () => {
    
    // --- Anti-Cheat Module ---
    
    const cheatWarning = document.getElementById('cheatWarning');
    const dismissWarningBtn = document.getElementById('dismissWarning');

    const showWarning = () => {
        cheatWarning.classList.remove('hidden');
    };

    dismissWarningBtn.addEventListener('click', () => {
        cheatWarning.classList.add('hidden');
    });

    // 1. Disable Right Click
    document.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        // Optional: showWarning(); // Can be annoying if accidental, just blocking is often enough
    });

    // 2. Disable Keyboard Shortcuts for Inspector/Source
    document.addEventListener('keydown', (e) => {
        // F12
        if (e.key === 'F12') {
            e.preventDefault();
            showWarning();
        }
        
        // Ctrl+Shift+I / Cmd+Opt+I (Inspector)
        // Ctrl+Shift+J / Cmd+Opt+J (Console)
        // Ctrl+Shift+C / Cmd+Opt+C (Element Selector)
        // Ctrl+U / Cmd+U (View Source)
        if ((e.ctrlKey || e.metaKey) && 
            (['i', 'I', 'j', 'J', 'c', 'C', 'u', 'U'].includes(e.key) || e.shiftKey && ['i', 'I', 'j', 'J', 'c', 'C'].includes(e.key))) {
            e.preventDefault();
            showWarning();
        }

        // Disable Paste shortcuts (Ctrl+V / Cmd+V)
        if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V')) {
            e.preventDefault();
            // Optional: alert('Pasting is not allowed.');
        }
    });

    // 3. Disable Paste Events on Inputs
    const inputs = document.querySelectorAll('input, textarea');
    inputs.forEach(input => {
        input.addEventListener('paste', (e) => {
            e.preventDefault();
            // alert('Pasting is disabled for this assignment.');
        });
        
        input.addEventListener('copy', (e) => {
             e.preventDefault();
        });
    });

    // 4. Debugger Trap (The "Warning" for opening inspector)
    // If devtools is open, this debugger statement will pause execution.
    // It's a common obfuscation/anti-debug technique.
    setInterval(() => {
        const start = new Date().getTime();
        try {
            debugger;
        } catch (e) {}
        const end = new Date().getTime();
        
        // If the debugger paused execution, the time difference will be significant
        if (end - start > 100) {
            showWarning();
        }
    }, 1000);


    // --- Form Submission Module ---

    const form = document.getElementById('submissionForm');
    const successModal = document.getElementById('successModal');
    const closeModalBtn = document.getElementById('closeModal');
    const submitBtn = document.getElementById('submitBtn');

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        // Basic Validation
        const formData = new FormData(form);
        const data = Object.fromEntries(formData.entries());

        if (!data.student_id) {
            alert("Student ID is missing. Please ensure you accessed this page correctly.");
            return;
        }

        // Visual Feedback
        const originalBtnText = submitBtn.innerHTML;
        submitBtn.innerHTML = '<span>Submitting...</span>';
        submitBtn.disabled = true;

        try {
            const response = await fetch('/submit', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: new URLSearchParams(formData)
            });

            const result = await response.json();

            if (result.status === 'success') {
                successModal.classList.remove('hidden');
                form.reset();
            } else {
                alert('Error: ' + result.message);
            }

        } catch (error) {
            console.error('Error:', error);
            alert('An unexpected error occurred. Please try again.');
        } finally {
            submitBtn.innerHTML = originalBtnText;
            submitBtn.disabled = false;
        }
    });

    closeModalBtn.addEventListener('click', () => {
        successModal.classList.add('hidden');
    });
});
